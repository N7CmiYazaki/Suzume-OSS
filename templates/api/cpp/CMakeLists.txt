cmake_minimum_required(VERSION 3.20)
project(suzume_api LANGUAGES CXX)

include(FetchContent)
find_package(Threads REQUIRED)
if(POLICY CMP0135)
  cmake_policy(SET CMP0135 NEW)
endif()
FetchContent_Declare(httplib
  URL https://codeload.github.com/yhirose/cpp-httplib/tar.gz/refs/tags/v0.28.0
  URL_HASH SHA256=ccb32f9832c906d571f61794f453223dbb724ba738265551e3cd28ca325b529d
)
FetchContent_MakeAvailable(httplib)

add_executable(suzume-api main.cpp)
target_compile_features(suzume-api PRIVATE cxx_std_17)
target_link_libraries(suzume-api PRIVATE httplib::httplib Threads::Threads)
