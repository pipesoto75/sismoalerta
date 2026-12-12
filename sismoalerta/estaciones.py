"""Tabla de estaciones: id, coordenadas y sensibilidad del canal vertical (cuentas por m/s)."""
import csv


def cargar(ruta):
    """CSV con columnas: id,lat,lon,sensibilidad"""
    coords, sens = {}, {}
    with open(ruta, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            coords[r["id"]] = (float(r["lat"]), float(r["lon"]))
            sens[r["id"]] = float(r["sensibilidad"])
    return coords, sens


def guardar(ruta, coords, sens):
    with open(ruta, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["id", "lat", "lon", "sensibilidad"])
        for k, (la, lo) in coords.items():
            w.writerow([k, f"{la:.5f}", f"{lo:.5f}", f"{sens[k]:.6g}"])
