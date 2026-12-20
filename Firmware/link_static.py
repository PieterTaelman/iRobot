# Link the native program statically so program.exe runs without the MinGW
# DLLs (libstdc++, libgcc, winpthread) on PATH.
Import("env")

env.Append(LINKFLAGS=["-static", "-static-libgcc", "-static-libstdc++"])
