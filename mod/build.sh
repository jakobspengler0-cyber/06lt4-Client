#!/bin/sh
# Usage: CP="path/to/fabric-loader.jar:sponge-mixin.jar:lwjgl.jar:lwjgl-glfw.jar:lwjgl-opengl.jar" ./build.sh
# Needs JDK 17 or newer. On Windows separate the jars with ; instead of :
set -e
cd "$(dirname "$0")"
: "${CP:?Set CP to the required jars, see the comment above}"
rm -rf out && mkdir out
javac -encoding UTF-8 --release 8 -proc:none -Xlint:-options -cp "$CP" -d out $(find src -name '*.java')
cp -r res/* out/
jar --create --file 06lt4-client.jar -C out .
