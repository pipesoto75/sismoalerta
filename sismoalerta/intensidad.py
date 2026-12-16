"""Intensidad instrumental (Mercalli modificada) a partir del movimiento del suelo.

Worden, Gerstenberger, Rhoades y Wald (2012), relaciones para California usadas por ShakeMap del USGS:
  PGA (cm/s²): MMI = 1.78 + 1.55 log10(PGA)        si log10(PGA) <= 1.57;  si no, MMI = -1.60 + 3.70 log10(PGA)
  PGV (cm/s):  MMI = 3.78 + 1.47 log10(PGV)        si log10(PGV) <= 0.53;  si no, MMI =  2.89 + 3.16 log10(PGV)
Se toma la mayor de las dos y se limita a [1, 10]. Es una estimación instrumental, no la intensidad observada.
"""
import math


def mmi_pga(pga_cm_s2: float) -> float:
    if pga_cm_s2 <= 0:
        return 1.0
    l = math.log10(pga_cm_s2)
    return 1.78 + 1.55 * l if l <= 1.57 else -1.60 + 3.70 * l


def mmi_pgv(pgv_cm_s: float) -> float:
    if pgv_cm_s <= 0:
        return 1.0
    l = math.log10(pgv_cm_s)
    return 3.78 + 1.47 * l if l <= 0.53 else 2.89 + 3.16 * l


def mmi(pga_cm_s2: float, pgv_cm_s: float) -> float:
    return max(1.0, min(10.0, max(mmi_pga(pga_cm_s2), mmi_pgv(pgv_cm_s))))
