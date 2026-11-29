# Builds the kept parts of whisper.cpp and ggml, with Dayplait's small interface, as static
# libraries. The files under ../vendor are used unmodified; this file replaces whisper.cpp's own
# top-level build, which would also build parts Dayplait does not use.
cmake_minimum_required(VERSION 3.15)
project(dayplait_engine C CXX)

set(VENDOR ${CMAKE_CURRENT_SOURCE_DIR}/../vendor/whisper.cpp)

# one folder for every library, also with generators that add a folder per configuration
set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/out)
foreach(config RELEASE DEBUG RELWITHDEBINFO MINSIZEREL)
    set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY_${config} ${CMAKE_BINARY_DIR}/out)
endforeach()

set(BUILD_SHARED_LIBS     OFF CACHE BOOL "" FORCE)
# never tune for the computer that builds: the app must run on other people's computers
set(GGML_NATIVE           OFF CACHE BOOL "" FORCE)
# no extra runtime library, and nothing downloaded while building
set(GGML_OPENMP           OFF CACHE BOOL "" FORCE)
set(GGML_CPU_KLEIDIAI     OFF CACHE BOOL "" FORCE)
set(GGML_BACKEND_DL       OFF CACHE BOOL "" FORCE)
set(GGML_CCACHE           OFF CACHE BOOL "" FORCE)

# Chosen by build.rs from the processor being built for, so that a build made for the other
# processor gets the same settings as a build made on it.
if (DAYPLAIT_ARCH STREQUAL "x86_64")
    foreach(feature SSE42 AVX AVX2 BMI2 FMA F16C)
        set(GGML_${feature}   ON  CACHE BOOL "" FORCE)
    endforeach()
    foreach(feature AVX512 AVX_VNNI)
        set(GGML_${feature}   OFF CACHE BOOL "" FORCE)
    endforeach()
endif()

# the graphics processor is used on Apple Silicon only; its shaders are built into the library
if (APPLE AND DAYPLAIT_ARCH STREQUAL "aarch64")
    set(GGML_METAL               ON  CACHE BOOL "" FORCE)
    set(GGML_METAL_EMBED_LIBRARY ON  CACHE BOOL "" FORCE)
else()
    set(GGML_METAL               OFF CACHE BOOL "" FORCE)
endif()

add_subdirectory(${VENDOR}/ggml ggml)

add_library(dayplait_engine STATIC
    ${VENDOR}/src/whisper.cpp
    shim.cpp
    aneforge_stub.cpp
)
target_include_directories(dayplait_engine PRIVATE ${VENDOR}/src ${VENDOR}/include)
target_compile_definitions(dayplait_engine PRIVATE WHISPER_VERSION="1.9.6")
target_compile_features(dayplait_engine PRIVATE cxx_std_17)
target_link_libraries(dayplait_engine PUBLIC ggml)
