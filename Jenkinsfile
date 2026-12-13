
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

        // ======================================
        // 1. CHECKOUT
        // ======================================

        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        // ======================================
        // 2. VALIDATE PROJECT STRUCTURE
        // ======================================

        stage('Validate Project Structure') {
            steps {
                sh '''
                    set -eu

                    for file in \
                        frontend/package.json \
                        frontend/package-lock.json \
                        frontend/Dockerfile \
                        backend/package.json \
                        backend/package-lock.json \
                        backend/Dockerfile \
                        database/init.sql \
                        docker-compose.yml \
                        monitoring/prometheus.yml
                    do
                        if [ ! -f "$file" ]; then
                            echo "ERROR: Required file not found: $file" >&2
                            exit 1
                        fi
                    done

                    echo "Project structure is valid."
                '''

                script {
                    def namespace = params.DOCKERHUB_NAMESPACE?.trim()

                    if (!namespace ||
                        namespace.length() > 255 ||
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

        // ======================================
        // 3. INSTALL DEPENDENCIES
        // ======================================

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

        // ======================================
        // 4. TEST APPLICATION
        // ======================================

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

        // ======================================
        // 5. BUILD DOCKER IMAGES
        // ======================================

        stage('Build Docker Images') {
            steps {
                sh '''
                    set -eu

                    docker build --pull \
                        -t "$FRONTEND_IMAGE:$IMAGE_TAG" ./frontend

                    docker build --pull \
                        -t "$BACKEND_IMAGE:$IMAGE_TAG" ./backend

                    echo "Docker images built successfully."
                '''
            }
        }

        // ======================================
        // 6. PUSH IMAGES TO DOCKER HUB
        // ======================================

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
                            docker login \
                                --username "$DOCKERHUB_USER" \
                                --password-stdin

                        docker push "$FRONTEND_IMAGE:$IMAGE_TAG"
                        docker push "$BACKEND_IMAGE:$IMAGE_TAG"

                        echo "Application images pushed successfully."
                    '''
                }
            }
        }

        // ======================================
        // 7. DEPLOY APPLICATION AND MONITORING
        // ======================================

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
                    ),

                    string(
                        credentialsId: 'grafana-admin-password',
                        variable: 'GRAFANA_ADMIN_PASSWORD'
                    )

                ]) {

                    sh '''
                        set -eu
                        set +x

                        # ======================================
                        # ENVIRONMENT VARIABLES
                        # ======================================

                        export DOCKERHUB_NAMESPACE="$DOCKERHUB_NAMESPACE"
                        export IMAGE_TAG="$IMAGE_TAG"
                        export FRONTEND_PORT=8082
                        export BACKEND_PORT=5000

                        export MYSQL_INIT_SQL_PATH=/var/lib/jenkins/hostel-management/init.sql

                        export PROMETHEUS_CONFIG_PATH=/var/lib/jenkins/hostel-management/prometheus.yml

                        export ADMIN_EMAIL=admin@hostel.local
                        export CORS_ORIGIN='*'

                        trap 'docker logout >/dev/null 2>&1 || true' EXIT

                        # ======================================
                        # CHECK DOCKER COMPOSE
                        # ======================================

                        echo "Checking Docker Compose..."

                        docker compose version

                        # ======================================
                        # SAVE PROMETHEUS CONFIGURATION
                        # OUTSIDE JENKINS WORKSPACE
                        # ======================================

                        echo "Saving persistent Prometheus configuration..."

                        install -D -m 644 \
                            monitoring/prometheus.yml \
                            "$PROMETHEUS_CONFIG_PATH"

                        if [ ! -f "$PROMETHEUS_CONFIG_PATH" ]; then
                            echo "ERROR: Prometheus configuration was not saved."
                            exit 1
                        fi

                        # ======================================
                        # VALIDATE DOCKER COMPOSE
                        # ======================================

                        echo "Validating Docker Compose configuration..."

                        docker compose config --quiet

                        # ======================================
                        # LOGIN TO DOCKER HUB
                        # ======================================

                        echo "Logging in to Docker Hub..."

                        printf '%s' "$DOCKERHUB_TOKEN" |
                            docker login \
                                --username "$DOCKERHUB_USER" \
                                --password-stdin

                        # ======================================
                        # PULL APPLICATION AND MONITORING IMAGES
                        # ======================================

                        echo "Pulling application and monitoring images..."

                        docker compose pull \
                            backend \
                            frontend \
                            prometheus \
                            grafana \
                            cadvisor \
                            node-exporter

                        # ======================================
                        # REMOVE OLD MONITORING CONTAINERS
                        # ======================================

                        echo "Checking old monitoring containers..."

                        for container in \
                            hostel-prometheus \
                            hostel-grafana \
                            hostel-cadvisor \
                            hostel-node-exporter
                        do
                            if docker container inspect "$container" >/dev/null 2>&1; then
                                echo "Removing old monitoring container: $container"
                                docker rm -f "$container"
                            fi
                        done

                        # ======================================
                        # START APPLICATION AND MONITORING
                        # ======================================

                        echo "Starting application and monitoring services..."

                        docker compose up -d --no-build

                        # ======================================
                        # CHECK BACKEND HEALTH
                        # ======================================

                        echo "Checking backend health..."

                        backend_ready=false

                        for attempt in $(seq 1 30); do
                            if curl --fail --silent \
                                http://127.0.0.1:5000/api/health >/dev/null; then

                                backend_ready=true
                                break
                            fi

                            echo "Backend not ready: attempt $attempt/30"
                            sleep 5
                        done

                        if [ "$backend_ready" != true ]; then
                            echo "ERROR: Backend health check failed."

                            docker compose ps
                            docker compose logs --tail=100 backend mysql

                            exit 1
                        fi

                        # ======================================
                        # CHECK BACKEND PROMETHEUS METRICS
                        # ======================================

                        echo "Checking backend Prometheus metrics..."

                        if ! curl --fail --silent \
                            http://127.0.0.1:5000/metrics >/dev/null; then

                            echo "ERROR: Backend metrics endpoint failed."

                            docker compose logs --tail=100 backend

                            exit 1
                        fi

                        echo "Backend metrics endpoint is working."

                        # ======================================
                        # CHECK FRONTEND
                        # ======================================

                        echo "Checking frontend..."

                        frontend_ready=false

                        for attempt in $(seq 1 12); do
                            if curl --fail --silent \
                                http://127.0.0.1:8082/ >/dev/null; then

                                frontend_ready=true
                                break
                            fi

                            echo "Frontend not ready: attempt $attempt/12"
                            sleep 5
                        done

                        if [ "$frontend_ready" != true ]; then
                            echo "ERROR: Frontend health check failed."

                            docker compose ps
                            docker compose logs --tail=100 frontend

                            exit 1
                        fi

                        # ======================================
                        # CHECK PROMETHEUS
                        # ======================================

                        echo "Checking Prometheus..."

                        prometheus_ready=false

                        for attempt in $(seq 1 12); do
                            if curl --fail --silent \
                                http://127.0.0.1:9090/-/healthy >/dev/null; then

                                prometheus_ready=true
                                break
                            fi

                            echo "Prometheus not ready: attempt $attempt/12"
                            sleep 5
                        done

                        if [ "$prometheus_ready" != true ]; then
                            echo "ERROR: Prometheus health check failed."

                            docker compose logs --tail=100 prometheus

                            exit 1
                        fi

                        # ======================================
                        # CHECK NODE EXPORTER CONTAINER
                        # ======================================

                        echo "Checking Node Exporter..."

                        node_exporter_ready=false

                        for attempt in $(seq 1 12); do
                            if [ "$(docker inspect \
                                --format='{{.State.Running}}' \
                                hostel-node-exporter 2>/dev/null || true)" = "true" ]; then

                                node_exporter_ready=true
                                break
                            fi

                            echo "Node Exporter not ready: attempt $attempt/12"
                            sleep 5
                        done

                        if [ "$node_exporter_ready" != true ]; then
                            echo "ERROR: Node Exporter container is not running."

                            docker compose logs --tail=100 node-exporter

                            exit 1
                        fi

                        echo "Node Exporter container is running."

                        # ======================================
                        # CHECK NODE EXPORTER PROMETHEUS TARGET
                        # ======================================

                        echo "Checking Node Exporter Prometheus target..."

                        node_target_ready=false

                        for attempt in $(seq 1 12); do
                            if curl --fail --silent --get \
                                --data-urlencode 'query=up{job="node-exporter"}' \
                                http://127.0.0.1:9090/api/v1/query |
                                grep -q '"1"'; then

                                node_target_ready=true
                                break
                            fi

                            echo "Node Exporter target not ready: attempt $attempt/12"
                            sleep 5
                        done

                        if [ "$node_target_ready" != true ]; then
                            echo "ERROR: Prometheus is not scraping Node Exporter successfully."

                            echo "Check http://localhost:9090/targets"

                            docker compose logs --tail=100 node-exporter prometheus

                            exit 1
                        fi

                        echo "Node Exporter is running and Prometheus is scraping it."

                        # ======================================
                        # CHECK GRAFANA
                        # ======================================

                        echo "Checking Grafana..."

                        grafana_ready=false

                        for attempt in $(seq 1 12); do
                            if curl --fail --silent \
                                http://127.0.0.1:3000/api/health >/dev/null; then

                                grafana_ready=true
                                break
                            fi

                            echo "Grafana not ready: attempt $attempt/12"
                            sleep 5
                        done

                        if [ "$grafana_ready" != true ]; then
                            echo "ERROR: Grafana health check failed."

                            docker compose logs --tail=100 grafana

                            exit 1
                        fi

                        # ======================================
                        # DEPLOYMENT SUMMARY
                        # ======================================

                        echo "======================================"
                        echo "APPLICATION AND MONITORING DEPLOYED"
                        echo "======================================"

                        docker compose ps

                        echo "Frontend:      http://localhost:8082"
                        echo "Backend:       http://localhost:5000/api/health"
                        echo "Metrics:       http://localhost:5000/metrics"
                        echo "Prometheus:    http://localhost:9090"
                        echo "Grafana:       http://localhost:3000"
                        echo "Node Exporter: Internal port 9100"

                        echo "======================================"
                    '''
                }
            }
        }
    }

    // ======================================
    // 8. PIPELINE RESULTS
    // ======================================

    post {

        success {
            echo 'Build, tests, image publishing, application deployment and monitoring checks completed successfully.'
        }

        failure {
            echo 'Pipeline failed. Check the stage logs before retrying.'
        }

        always {
            deleteDir()
        }
    }
}
