FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NOEL_DATA_DIR=/app/data \
    HOST=0.0.0.0 \
    PORT=8000

WORKDIR /app

# The app has no third-party Python dependencies. The image is only Python +
# the static frontend and the two local ML assets used by the browser.
COPY server.py ./
COPY static ./static
COPY assets ./assets

RUN mkdir -p /app/data \
    && groupadd --gid 1000 noel \
    && useradd --uid 1000 --gid 1000 --create-home --shell /usr/sbin/nologin noel \
    && chown -R noel:noel /app

USER noel
EXPOSE 8000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)" || exit 1

CMD ["python", "server.py", "--host", "0.0.0.0", "--port", "8000"]
