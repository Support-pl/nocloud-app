FROM node:latest AS ui-builder

WORKDIR /app

COPY . .
RUN npm install -g pnpm
# nocloud-proto is a private GitHub repo: pass a token with read access as the
# "github_token" build secret (CI does). It is only set for this command via
# GIT_CONFIG_* env vars, so it never ends up in an image layer.
RUN --mount=type=secret,id=github_token \
    if [ -s /run/secrets/github_token ]; then \
      export GIT_CONFIG_COUNT=1 \
        GIT_CONFIG_KEY_0="url.https://x-access-token:$(cat /run/secrets/github_token)@github.com/.insteadOf" \
        GIT_CONFIG_VALUE_0="https://github.com/"; \
    fi && \
    pnpm install
RUN pnpm build

FROM golang:1.21-alpine as server-builder

RUN apk add upx
COPY go.mod go.sum main.go /go/src/github.com/support-pl/nocloud-app/
WORKDIR /go/src/github.com/support-pl/nocloud-app

RUN CGO_ENABLED=0 go build -ldflags="-s -w" -buildvcs=false -o app
RUN upx app

FROM alpine

COPY --from=ui-builder /app/dist/ /dist
COPY --from=server-builder /go/src/github.com/support-pl/nocloud-app/app /app

LABEL org.opencontainers.image.source https://github.com/support-pl/nocloud-app
LABEL nocloud.update "true"

EXPOSE 8080

ENTRYPOINT ["/app" ]
