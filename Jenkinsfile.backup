pipeline {
  agent any

  options {
    skipDefaultCheckout(true)
    timestamps()
  }

  parameters {
    string(
    name: 'DOCKERHUB_NAMESPACE',
    defaultValue: 'mizeroit',
    description: 'Docker Hub account or organization that owns hostel-frontend and hostel-backend'
)
  }

  environment {
    CI = 'true'
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Validate Project Structure') {
      steps {
        sh '''
          set -eu
          for file in \
            frontend/package.json frontend/package-lock.json frontend/Dockerfile \
            backend/package.json backend/package-lock.json backend/Dockerfile \
            database/init.sql
          do
            if [ ! -f "$file" ]; then
              echo "ERROR: Required project file not found: $file" >&2
              exit 1
            fi
          done
        '''
        script {
          def namespace = params.DOCKERHUB_NAMESPACE?.trim()
          if (!namespace || namespace.length() > 255 || !(namespace ==~ /[a-z0-9]+([._-][a-z0-9]+)*/)) {
            error('Set DOCKERHUB_NAMESPACE to a valid lowercase Docker Hub account or organization name.')
          }
          env.DOCKERHUB_NAMESPACE = namespace
          env.IMAGE_TAG = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
          env.FRONTEND_IMAGE = "docker.io/${env.DOCKERHUB_NAMESPACE}/hostel-frontend"
          env.BACKEND_IMAGE = "docker.io/${env.DOCKERHUB_NAMESPACE}/hostel-backend"
          echo "Building source commit ${env.IMAGE_TAG}"
        }
      }
    }

    stage('Install Dependencies') {
      steps {
        dir('frontend') {
          sh 'npm ci --no-audit --no-fund'
        }
        dir('backend') {
          sh 'npm ci --no-audit --no-fund'
        }
      }
    }

    stage('Test') {
      parallel {
        stage('Frontend') {
          steps {
            dir('frontend') {
              sh 'npm test --if-present'
              sh 'npm run build'
            }
          }
        }
        stage('Backend') {
          steps {
            dir('backend') {
              sh 'npm test --if-present'
              sh 'node --check server.js'
            }
          }
        }
      }
    }

    stage('Build Docker Images') {
      steps {
        sh '''
          #!/usr/bin/env bash
          set -euo pipefail
          docker build --pull -t "$FRONTEND_IMAGE:$IMAGE_TAG" ./frontend
          docker build --pull -t "$BACKEND_IMAGE:$IMAGE_TAG" ./backend
        '''
      }
    }

    stage('Push to Docker Hub') {
      steps {
        withCredentials([usernamePassword(
          credentialsId: 'dockerhub-credentials',
          usernameVariable: 'DOCKERHUB_USER',
          passwordVariable: 'DOCKERHUB_TOKEN'
        )]) {
          sh '''
            #!/usr/bin/env bash
            set -euo pipefail
            set +x
            trap 'docker logout >/dev/null 2>&1 || true' EXIT
            printf '%s' "$DOCKERHUB_TOKEN" | docker login --username "$DOCKERHUB_USER" --password-stdin
            docker push "$FRONTEND_IMAGE:$IMAGE_TAG"
            docker push "$BACKEND_IMAGE:$IMAGE_TAG"
          '''
        }
      }
    }
  }

  post {
    always {
      deleteDir()
    }
  }
}

