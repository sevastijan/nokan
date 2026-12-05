// Slack "deployment card" for the Nokan Jenkins job (copied from frostbase-crm ci/slack.groovy).
//
// One message per build, posted at start and updated in place (chat.update) as
// stages progress: colored status bar, step timeline with durations, the commits
// that ship since the last successful run of the same target, and action buttons.
//
// Usage (declarative pipeline, after checkout):
//   def ci                                   // top level of the Jenkinsfile
//   ci = load "ci/slack.groovy"
//   ci.init(title: "Produkcja", subtitle: "nokan.nkdlab.space", target: "prod",
//           path: "", steps: ["Bezpieczeństwo", "Testy", "Build", "Deploy"],
//           openUrl: "https://nokan.nkdlab.space", openLabel: "Otwórz",
//           doneText: "na produkcji")
//   ci.begin("Testy")                        // at the start of each stage
//   ci.note("Testy", "12/12")                // optional per-step detail
//   ci.warn("Bezpieczeństwo", "SAST: 2")     // optional: step done with a warning
//   ci.finish("SUCCESS")                     // in post { success / failure / unstable }
//
// Posts with the Talos bot token (credential slack-token-talos) via the Slack Web API;
// the slackSend step is not used because the controller's global Slack baseUrl points
// to another workspace. Notification errors never fail the build.

import groovy.json.JsonOutput
import groovy.transform.Field

@Field String CHANNEL = "C0CPD8WSCAX" // #in--nokan-notifications (id survives renames)
@Field String REPO_URL = "https://github.com/sevastijan/nokan"
@Field String ICON_URL = "https://nokan.nkdlab.space/apple-touch-icon.png"

@Field Map cfg = [:]
@Field List stageList = []
@Field String ts = null
@Field String channelId = null
@Field long startedAt = 0L
@Field String sha = ""
@Field String shortSha = ""
@Field String author = ""
@Field String subject = ""
@Field String prevSha = null
@Field List changes = []
@Field String statusOverride = null

/** Starts the card. Must run inside the checked-out workspace. */
def init(Map c) {
    cfg = c
    startedAt = System.currentTimeMillis()
    stageList = (c.steps ?: []).collect { [name: it, status: "pending", started: 0L, ms: 0L, note: ""] }
    sha = sh(script: "git rev-parse HEAD", returnStdout: true).trim()
    shortSha = sha.take(7)
    author = sh(script: "git log -1 --format=%an", returnStdout: true).trim()
    subject = sh(script: "git log -1 --format=%s", returnStdout: true).trim()
    env.BUILT_SHA = sha
    env.CI_TARGET = c.target ?: ""
    prevSha = previousSuccessfulSha(c.target ?: "")
    changes = collectChanges(prevSha, c.path ?: ".")
    publish("RUNNING")
    return this
}

/** Marks a step as running; the previously running step becomes done. */
def begin(String name) {
    long now = System.currentTimeMillis()
    closeRunning("ok", now)
    def s = stageList.find { it.name == name }
    if (s == null) {
        s = [name: name, status: "pending", started: 0L, ms: 0L, note: ""]
        stageList << s
    }
    s.status = "running"
    s.started = now
    publish("RUNNING")
}

/** Attaches a short detail to a step, e.g. "1104/1104" or "0 nowych · 8 znanych". */
def note(String name, String text) {
    def s = stageList.find { it.name == name }
    if (s != null) {
        s.note = text
    }
}

/** Marks a step as finished with a warning (e.g. SAST findings) without failing the build. */
def warn(String name, String text) {
    def s = stageList.find { it.name == name }
    if (s != null) {
        if (s.status == "running") {
            s.ms = System.currentTimeMillis() - s.started
        }
        s.status = "warn"
        s.note = text
    }
}

/** Final update. result: SUCCESS | UNSTABLE | FAILURE | ABORTED; text overrides the status line. */
def finish(String result, String text = null) {
    statusOverride = text
    long now = System.currentTimeMillis()
    closeRunning(result == "SUCCESS" || result == "UNSTABLE" ? "ok" : "fail", now)
    stageList.findAll { it.status == "pending" }.each { it.status = result == "SUCCESS" || result == "UNSTABLE" ? "skip" : "pending" }
    publish(result)
}

// ---------------------------------------------------------------- internals

@NonCPS
def closeRunning(String status, long now) {
    stageList.findAll { it.status == "running" }.each {
        it.status = status
        it.ms = now - it.started
    }
}

/** SHA built by the last successful run of this job with the same target. */
def previousSuccessfulSha(String target) {
    def b = currentBuild.previousBuild
    int guard = 0
    while (b != null && guard < 40) {
        def vars = b.buildVariables
        if (b.result == "SUCCESS" && vars.BUILT_SHA && (vars.CI_TARGET ?: "") == target) {
            return vars.BUILT_SHA
        }
        b = b.previousBuild
        guard++
    }
    return null
}

/** Commits touching `path` since prevSha (max 8 shown), newest first. */
def collectChanges(String prev, String path) {
    String range = prev ? "${prev}..HEAD" : "-1 HEAD"
    String out = sh(
        script: "git log --no-merges --format='%h%x09%an%x09%s' ${range} -- ${path} 2>/dev/null | head -n 30 || true",
        returnStdout: true
    ).trim()
    if (!out) {
        return []
    }
    return out.split("\n").collect { line ->
        def p = line.split("\t", 3)
        [sha: p[0], author: p.length > 1 ? p[1] : "", subject: p.length > 2 ? p[2] : ""]
    }
}

@NonCPS
String fmt(long ms) {
    long s = Math.max(0L, (long) (ms / 1000L))
    if (s < 60) {
        return "${s}s"
    }
    long m = (long) (s / 60L)
    return "${m}m ${s % 60}s"
}

@NonCPS
String esc(String t) {
    return (t ?: "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
}

@NonCPS
def stepsLine() {
    def parts = stageList.collect { s ->
        String icon = [ok: "✅", fail: "❌", running: "⏳", warn: "⚠️", skip: "▫️"].get(s.status, "○")
        String label = s.status == "running" ? "*${s.name}*" : s.name
        String extra = ""
        if (s.ms > 0) {
            extra += "  ${fmt(s.ms)}"
        }
        if (s.note) {
            extra += "  ·  ${esc(s.note)}"
        }
        "${icon} ${label}${extra}"
    }
    return parts.join("      ")
}

@NonCPS
def button(String text, String url, String style = null) {
    def b = [type: "button", text: [type: "plain_text", text: text, emoji: true], url: url]
    if (style) {
        b.style = style
    }
    return b
}

@NonCPS
def render(String state) {
    boolean ok = state == "SUCCESS" || state == "UNSTABLE"
    boolean running = state == "RUNNING"
    String color = running ? "#ECB22E" : ok ? (state == "UNSTABLE" ? "#ECB22E" : "#2EB67D") : "#E01E5A"
    def failed = stageList.find { it.status == "fail" }
    String status = (!running && statusOverride) ? statusOverride : running ? "w toku…" :
        ok ? (cfg.doneText ?: "gotowe") :
        state == "ABORTED" ? "przerwane" :
        (failed ? "błąd na etapie „${failed.name}”" : "nie powiodło się")
    String icon = running ? "⏳" : ok ? (cfg.doneIcon ?: "✅") : state == "ABORTED" ? "⏹️" : "❌"
    String commitUrl = "${REPO_URL}/commit/${sha}"

    def blocks = []
    def head = [type: "section", text: [type: "mrkdwn",
        text: "${icon}  *${cfg.title}*  ·  ${cfg.subtitle ?: ""}\n*${status}*"]]
    if (ok && cfg.openUrl) {
        head.accessory = button(cfg.openLabel ?: "Otwórz", cfg.openUrl, "primary")
    }
    blocks << head
    blocks << [type: "section", text: [type: "mrkdwn", text: "<${commitUrl}|`${shortSha}`>  ${esc(subject)}"]]
    if (stageList) {
        blocks << [type: "context", elements: [[type: "mrkdwn", text: stepsLine()]]]
    }

    if (changes.size() > 1 || (prevSha && changes)) {
        String compare = prevSha ? "${REPO_URL}/compare/${prevSha.take(12)}...${sha.take(12)}" : commitUrl
        def shown = changes.take(8).collect { c ->
            "•  <${REPO_URL}/commit/${c.sha}|`${c.sha}`>  ${esc(c.subject)}  _— ${esc(c.author)}_"
        }
        if (changes.size() > 8) {
            shown << "_…i ${changes.size() - 8} więcej_"
        }
        String label = ok ? "Co weszło" : "Co wchodzi"
        blocks << [type: "section", text: [type: "mrkdwn",
            text: "*${label}*  ·  ${changes.size()} ${plural(changes.size(), 'commit', 'commity', 'commitów')}  ·  <${compare}|diff>\n" + shown.join("\n")]]
    }

    def footer = [
        [type: "image", image_url: ICON_URL, alt_text: "Nokan"],
        [type: "mrkdwn", text: "${esc(author)}  ·  ⏱ ${fmt(System.currentTimeMillis() - startedAt)}  ·  <${env.BUILD_URL}|${env.JOB_NAME} #${env.BUILD_NUMBER}>"]
    ]
    blocks << [type: "context", elements: footer]

    def actions = []
    if (ok && cfg.extraButton) {
        actions << button(cfg.extraButton.text, cfg.extraButton.url)
    }
    if (prevSha && changes) {
        actions << button("Diff", "${REPO_URL}/compare/${prevSha.take(12)}...${sha.take(12)}")
    }
    actions << button(ok || running ? "Logi" : "🔎 Zobacz logi", "${env.BUILD_URL}console", ok || running ? null : "danger")
    blocks << [type: "actions", elements: actions]

    String fallback = "${icon} ${cfg.title} · ${cfg.subtitle ?: ''} — ${status} (${shortSha})"
    return [text: fallback, attachments: [[color: color, blocks: blocks]]]
}

@NonCPS
String plural(int n, String one, String few, String many) {
    if (n == 1) {
        return one
    }
    int m10 = n % 10
    int m100 = n % 100
    return (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) ? few : many
}

def publish(String state) {
    try {
        def msg = render(state)
        msg.channel = channelId ?: CHANNEL
        if (ts) {
            msg.ts = ts
        }
        writeFile file: ".slack-payload.json", text: JsonOutput.toJson(msg)
        String method = ts ? "chat.update" : "chat.postMessage"
        withCredentials([string(credentialsId: "slack-token-talos", variable: "SLACK_TOKEN")]) {
            String resp = sh(
                script: """curl -sS -X POST -H "Authorization: Bearer \$SLACK_TOKEN" -H "Content-Type: application/json; charset=utf-8" --data @.slack-payload.json https://slack.com/api/${method} || true""",
                returnStdout: true
            ).trim()
            if (!resp.contains('"ok":true')) {
                echo "WARN: Slack ${method} failed: ${resp.take(300)}"
                return
            }
            if (!ts) {
                ts = jsonField(resp, "ts")
                channelId = jsonField(resp, "channel")
            }
        }
    } catch (err) {
        echo "WARN: Slack notification error: ${err}"
    }
}

/** Extracts a top-level string field from a Slack API JSON response. */
@NonCPS
String jsonField(String json, String key) {
    def m = (json =~ /"${key}":"([^"]+)"/)
    return m.find() ? m.group(1) : null
}

return this
