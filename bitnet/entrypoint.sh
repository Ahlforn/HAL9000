#!/bin/sh
set -eu
MODEL="$MODEL_DIR/ggml-model-i2_s.gguf"
if [ ! -f "$MODEL" ]; then
  echo "Downloading BitNet model (1.19 GB)..."
  curl -fSL --retry 3 -o "$MODEL.part" "$MODEL_URL" || { rm -f "$MODEL.part"; exit 1; }
  echo "$MODEL_SHA256  $MODEL.part" | sha256sum -c - || { rm -f "$MODEL.part"; exit 1; }
  mv "$MODEL.part" "$MODEL"
fi
exec llama-server -m "$MODEL" -c 4096 -np 1 --host 0.0.0.0 --port 8080 \
  --jinja --chat-template-file /etc/hal/chat.jinja \
  --override-kv tokenizer.ggml.eos_token_id=int:128009,tokenizer.ggml.pre=str:llama-bpe "$@"
