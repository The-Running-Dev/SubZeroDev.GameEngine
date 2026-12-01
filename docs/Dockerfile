# Example Dockerfile for extending the published docs-template image.
# The base image already uses /template as its workdir.
# Replace BASE_IMAGE if you want to target a specific tag or registry path.

# Pinned by digest (S159), to the same image as the root Dockerfile's docs stage; bump both together.
ARG BASE_IMAGE=ghcr.io/the-running-dev/docs-template:1.0.0-4b4732d@sha256:209598bc290210f523e7a625c32152137d72ed15d2dd27674927f1b1e1835dad
FROM ${BASE_IMAGE}

WORKDIR /template

# Copy local files over the base image so project-specific files override the
# image contents where paths overlap.
COPY . .

# Keep the base image startup command unless this derived image needs custom behavior.
CMD ["sh", "-c", "pnpm run start:docker"]