#!/bin/bash
set -e

mkdir -p /home/devuser/.local/share/opencode
mkdir -p /home/devuser/.config/opencode

chown -R devuser:devuser /home/devuser

exec gosu devuser "$@"