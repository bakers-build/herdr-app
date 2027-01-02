# No default: a build without the argument fails instead of taking some other Bun.
ARG BUN_VERSION
FROM oven/bun:${BUN_VERSION} AS bun

# Ubuntu 22.04 has glibc 2.35, older than the VM's Debian 12 (2.36), so its programs run there.
FROM ubuntu:22.04 AS tools
SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
RUN apt-get update -q \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    zip unzip openssh-client patchelf
# The libraries lie apart and each program finds them itself: nothing of the VM's system is
# overwritten and no LD_LIBRARY_PATH reaches a child process. glibc stays the VM's own.
RUN mkdir -p /out/opt/toolchain/bin /out/opt/toolchain/lib /out/usr/local/bin; \
  dpkg -L libc6 | sed 's|.*/||' | sort -u > /tmp/glibc; \
  for name in zip unzip ssh; do \
    program="/out/opt/toolchain/bin/$name"; \
    cp "/usr/bin/$name" "$program"; \
    ldd "$program" > /tmp/ldd; \
    if grep 'not found' /tmp/ldd; then exit 1; fi; \
    awk '$2 == "=>" { print $3 }' /tmp/ldd | while read -r lib; do \
      if ! grep -qxF "$(basename "$lib")" /tmp/glibc; then cp -L "$lib" /out/opt/toolchain/lib/; fi; \
    done; \
    patchelf --force-rpath --set-rpath '$ORIGIN/../lib' "$program"; \
    ln -s "/opt/toolchain/bin/$name" "/out/usr/local/bin/$name"; \
  done

FROM scratch
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=tools /out/ /
