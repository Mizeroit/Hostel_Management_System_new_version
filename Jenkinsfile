
pipeline {
  agent any

  options {
    skipDefaultCheckout(true)
    timestamps()
  }

  triggers {
    githubPush()
  }

  parameters {
    string(
      name: 'DOCKERHUB_NAMESPACE',
      defaultValue: 'mizeroit',
      description: 'Docker Hub account or organization'
    )
  }

  environment {
    CI = 'true'
    COMPOSE_PROJECT_NAME = 'hostel-management'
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
            database/init.sql docker-compose.yml
          do
            if [ ! -f "$file" ]; then
              echo "ERROR: Required file not found: $file" >&2
              exit 1
            fi
          done
        '''

        script {
          def namespace = params.DOCKERHUB_NAMESPACE?.trim()

          if (!namespace || namespace.length() > 255 ||
              !(namespace ==~ /[a-z0-9]+([._-][a-z0-9]+)*/)) {
            error('Invalid Docker Hub namespace.')
          }

          env.DOCKERHUB_NAMESPACE = namespace
          env.IMAGE_TAG = sh(
            script: 'git rev-parse HEAD',
            returnStdout: true
          ).trim()

          env.FRONTEND_IMAGE =
            "docker.io/${namespace}/hostel-frontend"
          env.BACKEND_IMAGE =
            "docker.io/${namespace}/hostel-backend"

          echo "Building commit: ${env.IMAGE_TAG}"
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
          set -eu
          docker build --pull \
            -t "$FRONTEND_IMAGE:$IMAGE_TAG" ./frontend

          docker build --pull \
            -t "$BACKEND_IMAGE:$IMAGE_TAG" ./backend
        '''
      }
    }

    stage('Push to Docker Hub') {
      steps {
        withCredentials([
          usernamePassword(
            credentialsId: 'dockerhub-credentials',
            usernameVariable: 'DOCKERHUB_USER',
            passwordVariable: 'DOCKERHUB_TOKEN'
          )
        ]) {
          sh '''
            set -eu
            set +x

            trap 'docker logout >/dev/null 2>&1 || true' EXIT

            printf '%s' "$DOCKERHUB_TOKEN" |
              docker login --username "$DOCKERHUB_USER" --password-stdin

            docker push "$FRONTEND_IMAGE:$IMAGE_TAG"
            docker push "$BACKEND_IMAGE:$IMAGE_TAG"
          '''
        }
      }
    }

    stage('Deploy with Docker Compose') {
      steps {
        withCredentials([
          usernamePassword(
            credentialsId: 'dockerhub-credentials',
            usernameVariable: 'DOCKERHUB_USER',
            passwordVariable: 'DOCKERHUB_TOKEN'
          ),
          string(
            credentialsId: 'mysql-root-password',
            variable: 'DB_ROOT_PASSWORD'
          ),
          string(
            credentialsId: 'mysql-app-password',
            variable: 'DB_PASSWORD'
          ),
          string(
            credentialsId: 'hostel-jwt-secret',
            variable: 'JWT_SECRET'
          ),
          string(
            credentialsId: 'hostel-admin-password',
            variable: 'ADMIN_PASSWORD'
          )
        ]) {
          sh '''
            set -eu
            set +x

            export DOCKERHUB_USERNAME="$DOCKERHUB_NAMESPACE"
            export IMAGE_TAG="$IMAGE_TAG"
            export FRONTEND_PORT=8082
            export BACKEND_PORT=5000
            export MYSQL_INIT_SQL_PATH=/var/lib/jenkins/hostel-management/init.sql
            export ADMIN_EMAIL=admin@hostel.local
            export CORS_ORIGIN='*'

            trap 'docker logout >/dev/null 2>&1 || true' EXIT

            echo "Checking Docker Compose..."
            docker compose version

            echo "Logging in to Docker Hub..."
            printf '%s' "$DOCKERHUB_TOKEN" |
              docker login --username "$DOCKERHUB_USER" --password-stdin

            echo "Pulling application images..."
            docker compose pull backend frontend

            echo "Starting application..."
            docker compose up -d --no-build

            echo "Checking backend health..."
            backend_ready=false

            for attempt in $(seq 1 30); do
              if curl --fail --silent \
                http://127.0.0.1:5000/api/health >/dev/null; then
                backend_ready=true
                break
              fi

              echo "Backend not ready yet: attempt $attempt/30"
              sleep 5
            done

            if [ "$backend_ready" != true ]; then
              echo "ERROR: Backend health check failed."
              docker compose ps
              docker compose logs --tail=100 backend mysql
              exit 1
            fi

            echo "Checking frontend..."
            frontend_ready=false

            for attempt in $(seq 1 12); do
              if curl --fail --silent \
                http://127.0.0.1:8082/ >/dev/null; then
                frontend_ready=true
                break
              fi

              echo "Frontend not ready yet: attempt $attempt/12"
              sleep 5
            done

            if [ "$frontend_ready" != true ]; then
              echo "ERROR: Frontend health check failed."
              docker compose ps
              docker compose logs --tail=100 frontend
              exit 1
            fi

            echo "Deployment successful."
            docker compose ps
            echo "Frontend: http://localhost:8082"
            echo "Backend:  http://localhost:5000/api/health"
          '''
        }
      }
    }
  }

  post {
    success {
      echo 'Build, tests, image publishing and deployment completed.'
    }

    failure {
      echo 'Pipeline failed. Check the stage logs before retrying.'
    }

    always {
      deleteDir()
    }
  }
}

