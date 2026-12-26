FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN grep -E '^(SQLAlchemy|psycopg)' requirements.txt > sync.txt && pip install --no-cache-dir -r sync.txt
COPY aliases.txt .
COPY backend/*.py ./backend/
ENV HOME=/app PYTHONDONTWRITEBYTECODE=1
CMD ["python", "-u", "-m", "backend.schedule"]
