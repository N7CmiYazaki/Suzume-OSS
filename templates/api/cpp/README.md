# Suzume API テンプレート（C++）

CMake 3.20 以降と C++17 対応コンパイラで実行します。

```sh
cmake -S . -B build
cmake --build build
./build/suzume-api
```

既定では `127.0.0.1:8080` で起動します。環境変数 `PORT` で変更できます。

```sh
curl --fail http://127.0.0.1:8080/health
curl --fail http://127.0.0.1:8080/ready
```

`main.cpp` にアプリケーションの API を追加できます。認証、TOTP、ユーザー管理が必要な場合は Rust API を選ぶか、選択した言語で実装してください。

CMake の初回構成時に cpp-httplib を取得します。Visual Studio などのマルチ構成ジェネレーターでは実行ファイルは構成別のサブディレクトリに生成されます。
