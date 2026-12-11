#!/bin/sh
# Lanza cm-worker-rs con candados de systemd. Bitácora: ~/builder-day/multiplayer/worker-rs.log
systemctl --user stop cm-worker-rs 2>/dev/null
exec systemd-run --user --unit cm-worker-rs --collect \
  -p NoNewPrivileges=yes -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=read-only \
  -p StandardOutput=append:$HOME/builder-day/multiplayer/worker-rs.log -p StandardError=append:$HOME/builder-day/multiplayer/worker-rs.log \
  -E HOME=$HOME $HOME/builder-day/multiplayer/rust/target/release/cm-worker-rs
