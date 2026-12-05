// Nokan CI/CD: build and deploy nokan.nkdlab.space on every push to main.
//
// Runs on the Jenkins controller (git + ssh only). The work happens over SSH on
// debian@57.131.20.39: code is shipped with `git archive` to /opt/nokan/app and deployed
// with ci/deploy.sh. Images are built while the old container keeps serving, migrations
// run before the swap (prisma migrate deploy), and the previous container comes back when
// the new one does not answer.
//
// Secrets stay on the server: the app environment, DATABASE_URL included, lives in
// /root/nokan-app.env (root-only). Jenkins holds only the SSH key and the Slack token.
//
// Triggered by a GitHub push webhook (generic-webhook-trigger, token "nokan").
// Manual run: set REF to any branch and tick FORCE_DEPLOY to deploy that branch.

def HOST = "debian@57.131.20.39"
def SSH_OPTS = "-o BatchMode=yes -o StrictHostKeyChecking=accept-new"
def APP_DIR = "/opt/nokan/app"
def SSH_CREDENTIALS = "costera-deploy-ssh"
// Slack: one live-updated card per build on #in--nokan-notifications (Talos bot, ci/slack.groovy).
def ci = null

pipeline {
    agent { label "built-in" }

    options {
        disableConcurrentBuilds()
        timeout(time: 30, unit: "MINUTES")
    }

    parameters {
        string(name: "REF", defaultValue: "refs/heads/main", description: "Git ref to build (set by the webhook)")
        booleanParam(name: "FORCE_DEPLOY", defaultValue: false, description: "Manual run: deploy REF even if it is not main")
    }

    triggers {
        GenericTrigger(
            genericVariables: [[key: "REF", value: "\$.ref"]],
            token: "nokan",
            causeString: "Push to \$REF",
            regexpFilterText: "\$REF",
            regexpFilterExpression: "^refs/heads/main\$"
        )
    }

    stages {
        stage("Prepare") {
            steps {
                script {
                    def branch = params.REF.replaceFirst("^refs/heads/", "")
                    env.DEPLOY = (branch == "main" || params.FORCE_DEPLOY) ? "yes" : "no"
                    env.SHORT = sh(script: "git rev-parse --short=7 HEAD", returnStdout: true).trim()
                    env.SUBJECT = sh(script: "git log -1 --format=%s", returnStdout: true).trim()
                    currentBuild.description = "${branch} (${env.SHORT})" + (env.DEPLOY == "yes" ? "" : " - skipped")
                    if (env.DEPLOY == "yes") {
                        ci = load "ci/slack.groovy"
                        ci.init(
                            title: "Produkcja",
                            subtitle: "nokan.nkdlab.space",
                            target: "prod",
                            path: "",
                            steps: ["Build", "Deploy"],
                            openUrl: "https://nokan.nkdlab.space",
                            openLabel: "🌐 Otwórz nokan.nkdlab.space",
                            doneText: "na produkcji",
                            doneIcon: "🚀"
                        )
                    } else {
                        echo "Branch ${branch} is not main and FORCE_DEPLOY is off, nothing to do."
                    }
                }
            }
        }

        stage("Build") {
            when { environment name: "DEPLOY", value: "yes" }
            steps {
                script { ci.begin("Build") }
                withCredentials([sshUserPrivateKey(credentialsId: SSH_CREDENTIALS, keyFileVariable: "KEY")]) {
                    sh """
                        set -e
                        R="ssh -i \$KEY ${SSH_OPTS} ${HOST}"
                        \$R 'rm -rf ${APP_DIR}.incoming && mkdir -p ${APP_DIR}.incoming'
                        git archive HEAD | \$R 'tar -x -C ${APP_DIR}.incoming'
                        \$R 'rm -rf ${APP_DIR}.prev && if [ -d ${APP_DIR} ]; then mv ${APP_DIR} ${APP_DIR}.prev; fi && mv ${APP_DIR}.incoming ${APP_DIR}'
                        \$R 'cd ${APP_DIR} && bash -s -- build' < ci/deploy.sh
                    """
                }
            }
        }

        stage("Deploy") {
            when { environment name: "DEPLOY", value: "yes" }
            steps {
                script { ci.begin("Deploy") }
                withCredentials([sshUserPrivateKey(credentialsId: SSH_CREDENTIALS, keyFileVariable: "KEY")]) {
                    sh """
                        set -e
                        ssh -i "\$KEY" ${SSH_OPTS} ${HOST} 'cd ${APP_DIR} && bash -s -- release' < ci/deploy.sh
                    """
                }
            }
        }
    }

    post {
        success { script { if (ci) { ci.finish("SUCCESS") } } }
        failure { script { if (ci) { ci.finish("FAILURE", "błąd, działa poprzednia wersja") } } }
        aborted { script { if (ci) { ci.finish("ABORTED") } } }
    }
}
