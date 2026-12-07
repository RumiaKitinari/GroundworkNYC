FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app/demo
WORKDIR /app
COPY demo/requirements*.txt demo/
COPY codes/requirements-access.txt codes/
RUN pip install --no-cache-dir -r demo/requirements-production.txt
COPY demo demo
COPY codes codes
RUN useradd --create-home groundwork && install -d -m 700 -o groundwork /app/instance
USER groundwork
EXPOSE 8000
CMD ["sh", "-ec", "python -m flask --app app init-accounts && exec gunicorn --bind 0.0.0.0:8000 --workers 1 --threads 4 --timeout 120 app:app"]
