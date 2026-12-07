#!/usr/bin/env sh
# Copyright 2026 Pleysier Jeroen
# SPDX-License-Identifier: AGPL-3.0-only
#
# Builds the Docker image with the version of backend/pom.xml (the only place the version is written), so it never has to be typed:
#   ./docker-build.sh                    -> plugged:1.2.0, plugged:1.2 and plugged:latest
#   ./docker-build.sh --no-cache         extra arguments go to docker build
#   IMAGE=registry.example.be/plugged ./docker-build.sh    another image name
#   RESTART=0 ./docker-build.sh          only build: leave the running containers alone
#
# After the build, every running container of a Docker Compose service with image $IMAGE:latest is recreated on the new image (with its
# own compose file, as `docker compose up -d <service>` would; `docker restart` would keep the old image). Containers not started by
# Compose are named but left alone.
set -eu
cd "$(dirname "$0")"
VERSION=$(tr -d '\r' < backend/pom.xml | sed -n 's:^    <version>\([^<]*\)</version>:\1:p' | head -1)
[ -n "$VERSION" ] || { echo "No <version> found in backend/pom.xml" >&2; exit 1; }
IMAGE=${IMAGE:-plugged}
MINOR=$(echo "$VERSION" | cut -d. -f1-2)
echo "Building $IMAGE:$VERSION (also $IMAGE:$MINOR and $IMAGE:latest)"
docker build --build-arg VERSION="$VERSION" -t "$IMAGE:$VERSION" -t "$IMAGE:$MINOR" -t "$IMAGE:latest" "$@" .

[ "${RESTART:-1}" = 0 ] && exit 0
# the running containers made from $IMAGE:latest (as written in their compose file; the image under that tag is the new one now)
for id in $(docker ps -q); do
    [ "$(docker inspect -f '{{.Config.Image}}' "$id")" = "$IMAGE:latest" ] || continue
    label() { docker inspect -f "{{index .Config.Labels \"com.docker.compose.$1\"}}" "$id"; }
    name=$(docker inspect -f '{{.Name}}' "$id" | sed 's:^/::')
    project=$(label project)
    service=$(label service)
    workdir=$(label project.working_dir)
    files=$(label project.config_files)
    if [ -z "$project" ] || [ -z "$service" ]; then
        echo "$name runs $IMAGE:latest but was not started by Docker Compose: restart it yourself" >&2
        continue
    fi
    # the compose files of the project, comma separated (relative ones are relative to its working directory)
    args=""
    old_ifs=$IFS
    IFS=,
    for file in $files; do
        case "$file" in /*) ;; *) file="$workdir/$file" ;; esac
        if [ ! -f "$file" ]; then
            IFS=$old_ifs
            echo "$name: compose file $file not found (a stack of Portainer, Dockge, ...?): recreate service $service there" >&2
            continue 2
        fi
        args="$args -f $file"
    done
    IFS=$old_ifs
    echo "Recreating $name (service $service of $project) on the new image"
    # shellcheck disable=SC2086 # $args holds the -f options, paths without spaces
    (cd "$workdir" && docker compose -p "$project" $args up -d --no-deps "$service")
done
