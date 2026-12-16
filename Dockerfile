# Imagen para los servicios de Fargate (x86_64, para construirla sin emulación en un portátil normal).
# Ingesta:  CMD ["python", "-m", "sismoalerta.ingesta"]
# Detector: CMD ["python", "-m", "sismoalerta.servicio_detector"]
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY sismoalerta ./sismoalerta
COPY datos ./datos
ENV PYTHONUNBUFFERED=1
CMD ["python", "-m", "sismoalerta.servicio_detector"]
