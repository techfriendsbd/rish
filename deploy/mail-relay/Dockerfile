FROM debian:bookworm-slim
ARG RISH_BUILD_REVISION
LABEL org.opencontainers.image.revision=$RISH_BUILD_REVISION

RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates postfix opendkim \
 && rm -rf /var/lib/apt/lists/* \
 && postconf -F smtp/inet/chroot=n

COPY --chmod=0644 main.cf senders /etc/postfix/
COPY --chmod=0644 opendkim.conf opendkim-internal-hosts /etc/
COPY --chmod=0755 start /usr/local/bin/start-rish-mail
ENTRYPOINT ["/usr/local/bin/start-rish-mail"]
