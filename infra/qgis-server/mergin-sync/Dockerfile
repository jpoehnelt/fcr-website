FROM python:3.12-slim
RUN pip install --no-cache-dir mergin-client==0.15.2
COPY sync.sh /usr/local/bin/sync.sh
USER 33:33
CMD ["/usr/local/bin/sync.sh"]
