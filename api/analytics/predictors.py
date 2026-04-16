from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, List, Dict
import math
import statistics

import numpy as np


@dataclass
class ForecastPoint:
    hour: str
    mean: int
    lower: int
    upper: int


@dataclass
class ForecastResult:
    csfloat_id: str
    asof_hour: str
    horizon_hours: int
    model: str
    history_points: int
    forecast: List[ForecastPoint]
    notes: str
    metrics: Dict[str, float | None]


class Predictor(Protocol):
    name: str

    def predict(
        self,
        csfloat_id: str,
        hours: List[str],
        prices: List[int | None],
        horizon_hours: int,
    ) -> ForecastResult: ...


def _hour_add(hour_key: str, h: int) -> str:
    from datetime import datetime, timedelta, timezone

    dt = datetime.fromisoformat(hour_key.replace("Z", "")).replace(tzinfo=timezone.utc)
    dt2 = dt + timedelta(hours=h)
    return dt2.strftime("%Y-%m-%dT%H:00")


def _finite_or_none(x: float) -> float | None:
    return float(x) if math.isfinite(x) else None


class RandomWalkDriftPredictor:
    name = "rw-drift"

    def predict(
        self,
        csfloat_id: str,
        hours: List[str],
        prices: List[int | None],
        horizon_hours: int,
    ) -> ForecastResult:
        pairs = [(h, p) for h, p in zip(hours, prices) if isinstance(p, int) and p > 0]
        if len(pairs) < 30:
            raise ValueError("not enough history for forecast")

        hours2, prices2 = zip(*pairs)
        asof_hour = str(hours2[-1])
        p0 = float(prices2[-1])

        rets: list[float] = []
        for i in range(1, len(prices2)):
            p_prev = float(prices2[i - 1])
            p_cur = float(prices2[i])
            if p_prev > 0 and p_cur > 0:
                rets.append(math.log(p_cur / p_prev))

        if len(rets) < 30:
            raise ValueError("not enough return history")

        mu = statistics.fmean(rets)
        sigma = statistics.pstdev(rets)

        z = 1.96
        out: List[ForecastPoint] = []
        logp0 = math.log(p0)

        for step in range(1, horizon_hours + 1):
            mean_log = logp0 + mu * step
            std_log = sigma * math.sqrt(step)

            low_log = mean_log - z * std_log
            high_log = mean_log + z * std_log

            mean_p = int(round(math.exp(mean_log)))
            low_p = int(round(math.exp(low_log)))
            high_p = int(round(math.exp(high_log)))

            out.append(
                ForecastPoint(
                    hour=_hour_add(asof_hour, step),
                    mean=max(0, mean_p),
                    lower=max(0, low_p),
                    upper=max(0, high_p),
                )
            )

        return ForecastResult(
            csfloat_id=csfloat_id,
            asof_hour=asof_hour,
            horizon_hours=horizon_hours,
            model=self.name,
            history_points=len(prices2),
            forecast=out,
            notes="Baseline random-walk with drift on log-returns; 95% CI.",
            metrics={
                "train_mape": None,
                "val_mape": None,
                "residual_sigma": _finite_or_none(float(sigma)),
            },
        )


def _mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    eps = 1e-9
    mask = np.abs(y_true) > eps
    if not np.any(mask):
        return float("nan")
    return float(np.mean(np.abs((y_pred[mask] - y_true[mask]) / y_true[mask])))


class RidgeLagPredictor:
    name = "ridge-lags"

    def __init__(
        self,
        ridge_alpha: float = 10.0,
        min_rows: int = 120,
        train_max: int = 2000,
    ) -> None:
        self.ridge_alpha = float(ridge_alpha)
        self.min_rows = int(min_rows)
        self.train_max = int(train_max)

    def predict(
        self,
        csfloat_id: str,
        hours: List[str],
        prices: List[int | None],
        horizon_hours: int,
    ) -> ForecastResult:
        pairs = [(h, p) for h, p in zip(hours, prices) if isinstance(p, int) and p > 0]
        if len(pairs) < 200:
            raise ValueError(
                "not enough history for ridge-lags forecast (need ~200+ points)"
            )

        hours2, prices2 = zip(*pairs)
        asof_hour = str(hours2[-1])
        y = np.asarray(prices2, dtype=np.float64) 

        X_rows: list[list[float]] = []
        y_rows: list[float] = []

        for t in range(len(y)):
            if t < 168:
                continue

            lag1 = y[t - 1]
            lag2 = y[t - 2]
            lag24 = y[t - 24]
            lag168 = y[t - 168]

            window = y[t - 24 : t]
            rm = float(np.mean(window))
            rs = float(np.std(window))

            X_rows.append(
                [float(lag1), float(lag2), float(lag24), float(lag168), rm, rs]
            )
            y_rows.append(float(y[t]))

        if len(X_rows) < self.min_rows:
            raise ValueError("not enough usable rows for ridge-lags")

        X = np.asarray(X_rows, dtype=np.float64)
        Y = np.asarray(y_rows, dtype=np.float64)

        if self.train_max and X.shape[0] > self.train_max:
            X = X[-self.train_max :]
            Y = Y[-self.train_max :]

        n = X.shape[0]
        n_val = max(20, int(0.10 * n))
        n_tr = max(1, n - n_val)

        X_tr, y_tr = X[:n_tr], Y[:n_tr]
        X_va, y_va = X[n_tr:], Y[n_tr:]

        mu = X_tr.mean(axis=0)
        sd = X_tr.std(axis=0)
        sd[sd == 0] = 1.0

        X_trs = (X_tr - mu) / sd
        X_vas = (X_va - mu) / sd

        y_mean = float(np.mean(y_tr))
        y_trc = y_tr - y_mean
        y_vac = y_va - y_mean

        d = X_trs.shape[1]
        A = X_trs.T @ X_trs + self.ridge_alpha * np.eye(d)
        b = X_trs.T @ y_trc
        w = np.linalg.solve(A, b)

        yhat_tr = (X_trs @ w) + y_mean
        yhat_va = (X_vas @ w) + y_mean

        train_mape = _mape(y_tr, yhat_tr)
        val_mape = _mape(y_va, yhat_va)

        resid = y_va - yhat_va
        sigma = float(np.std(resid)) if resid.size else float("nan")
        z = 1.96

        series = list(y.tolist())
        out: List[ForecastPoint] = []

        def get(i: int) -> float:
            return float(series[i])

        for step in range(1, horizon_hours + 1):
            t = len(series)

            lag1 = get(t - 1)
            lag2 = get(t - 2)
            lag24 = get(t - 24)
            lag168 = get(t - 168)
            window = np.asarray([get(j) for j in range(t - 24, t)], dtype=np.float64)
            rm = float(np.mean(window))
            rs = float(np.std(window))

            x = np.asarray([lag1, lag2, lag24, lag168, rm, rs], dtype=np.float64)
            xs = (x - mu) / sd

            mean = float(xs @ w) + y_mean

            if math.isfinite(sigma):
                lower = mean - z * sigma
                upper = mean + z * sigma
            else:
                lower = mean
                upper = mean

            mean_i = int(round(max(0.0, mean)))
            low_i = int(round(max(0.0, lower)))
            high_i = int(round(max(0.0, upper)))

            out.append(
                ForecastPoint(
                    hour=_hour_add(asof_hour, step),
                    mean=mean_i,
                    lower=low_i,
                    upper=high_i,
                )
            )

            series.append(float(mean_i))

        return ForecastResult(
            csfloat_id=csfloat_id,
            asof_hour=asof_hour,
            horizon_hours=horizon_hours,
            model=self.name,
            history_points=len(prices2),
            forecast=out,
            notes="Ridge regression on lag features (1,2,24,168) + rolling mean/std(24); autoregressive; 95% CI from val residual sigma.",
            metrics={
                "ridge_alpha": _finite_or_none(float(self.ridge_alpha)),
                "train_mape": _finite_or_none(float(train_mape)),
                "val_mape": _finite_or_none(float(val_mape)),
                "residual_sigma": _finite_or_none(float(sigma)),
            },
        )


def get_predictor(model: str) -> Predictor:
    m = (model or "").strip().lower()
    if m in ("rw", "rw-drift", "randomwalk", "random-walk"):
        return RandomWalkDriftPredictor()
    if m in ("ridge", "ridge-lags", "ridge_lags"):
        return RidgeLagPredictor()
    raise ValueError(f"unknown model '{model}'")