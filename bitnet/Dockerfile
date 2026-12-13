FROM ubuntu:24.04 AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates cmake ninja-build clang-18 libomp-18-dev g++ python3 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git init -q . && git remote add origin https://github.com/microsoft/BitNet.git \
 && git fetch -q --depth 1 origin 0b341e582afbf9e1011f24744b554c96a3477eb5 && git checkout -q FETCH_HEAD \
 && git submodule update --init --recursive --depth 1 \
 && test "$(git -C 3rdparty/llama.cpp rev-parse HEAD)" = 390c307752ab78fd8189f359d6954c9ba1be74af
# The model needs squared ReLU; upstream uses SiLU, which produces looping text.
# See microsoft/BitNet issue 588. Fails if the source no longer matches.
RUN f=3rdparty/llama.cpp/src/models/bitnet.cpp \
 && test "$(grep -c 'LLM_FFN_SILU, LLM_FFN_PAR' $f)" = 1 \
 && sed -i 's/LLM_FFN_SILU, LLM_FFN_PAR/LLM_FFN_RELU_SQR, LLM_FFN_PAR/' $f
RUN cmake -G Ninja -B build -DCMAKE_BUILD_TYPE=Release -DBITNET_X86_TL2=OFF \
    -DCMAKE_C_COMPILER=clang-18 -DCMAKE_CXX_COMPILER=clang++-18 \
    -DGGML_NATIVE=OFF -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_BMI2=ON \
    -DBUILD_SHARED_LIBS=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
    -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_COMMON=ON -DLLAMA_BUILD_SERVER=ON \
    -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF \
 && cmake --build build --target llama-server

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libgomp1 libomp5-18 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -r -u 10001 hal && mkdir /models && chown hal /models
COPY --from=build /src/build/bin/llama-server /usr/local/bin/llama-server
COPY chat.jinja /etc/hal/chat.jinja
COPY --chmod=755 entrypoint.sh /usr/local/bin/hal-entrypoint
ENV MODEL_DIR=/models \
    MODEL_URL=https://huggingface.co/microsoft/bitnet-b1.58-2B-4T-gguf/resolve/a1f2f1c765812aa8af3f6eda4a313707064bba15/ggml-model-i2_s.gguf \
    MODEL_SHA256=4221b252fdd5fd25e15847adfeb5ee88886506ba50b8a34548374492884c2162
USER hal
VOLUME /models
EXPOSE 8080
ENTRYPOINT ["hal-entrypoint"]
