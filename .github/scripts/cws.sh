#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Atakan Özkan
# SPDX-License-Identifier: AGPL-3.0-only
# See COPYRIGHT and LICENSE in the project root.
#
# Chrome Web Store API v2 helper for GitHub Actions.
#   cws.sh status          -> print the item's store/review status
#   cws.sh upload <zip>    -> upload a new package and wait until processed
#   cws.sh publish         -> submit the uploaded package for review
# Needs CWS_TOKEN (short-lived OAuth token), CWS_PUBLISHER_ID, CWS_ITEM_ID.
# Docs: https://developer.chrome.com/docs/webstore/using-api
set -euo pipefail

: "${CWS_TOKEN:?CWS_TOKEN is required}"
: "${CWS_PUBLISHER_ID:?CWS_PUBLISHER_ID is required}"
: "${CWS_ITEM_ID:?CWS_ITEM_ID is required}"

API="https://chromewebstore.googleapis.com"
ITEM="publishers/${CWS_PUBLISHER_ID}/items/${CWS_ITEM_ID}"
SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"

# call METHOD URL [curl args...] -> response body on stdout; fails on non-2xx.
call() {
    local method=$1 url=$2 body code
    shift 2
    body=$(mktemp)
    code=$(curl -sS -o "$body" -w '%{http_code}' -X "$method" \
        -H "Authorization: Bearer ${CWS_TOKEN}" "$@" "$url")
    if [[ $code != 2* ]]; then
        echo "::error::${method} ${url##*/} returned HTTP ${code}" >&2
        cat "$body" >&2
        rm -f "$body"
        return 1
    fi
    cat "$body"
    rm -f "$body"
}

fetch_status() {
    call GET "${API}/v2/${ITEM}:fetchStatus"
}

cmd_status() {
    local status
    status=$(fetch_status)
    jq . <<<"$status"
    {
        echo "### Chrome Web Store status"
        echo '```json'
        jq '{itemId, published: .publishedItemRevisionStatus, submitted: .submittedItemRevisionStatus, lastAsyncUploadState, takenDown, warned}' <<<"$status"
        echo '```'
    } >>"$SUMMARY"
}

cmd_upload() {
    local zip=${1:?zip path required} response state version attempt
    [[ -f $zip ]] || { echo "::error::Package not found: $zip" >&2; return 1; }
    response=$(call POST "${API}/upload/v2/${ITEM}:upload" -T "$zip")
    jq . <<<"$response"
    state=$(jq -r '.uploadState // empty' <<<"$response")
    version=$(jq -r '.crxVersion // empty' <<<"$response")
    for attempt in $(seq 1 30); do
        [[ $state == IN_PROGRESS ]] || break
        echo "Upload still processing (attempt ${attempt}/30)..."
        sleep 10
        state=$(fetch_status | jq -r '.lastAsyncUploadState // empty')
    done
    if [[ $state != SUCCEEDED ]]; then
        echo "::error::Upload did not succeed (state: ${state:-unknown})" >&2
        return 1
    fi
    if [[ -n ${EXPECTED_VERSION:-} && -n $version && $version != "$EXPECTED_VERSION" ]]; then
        echo "::error::Store parsed version ${version}, expected ${EXPECTED_VERSION}" >&2
        return 1
    fi
    echo "- Uploaded package: \`${zip##*/}\` (version ${version:-${EXPECTED_VERSION:-?}})" >>"$SUMMARY"
}

cmd_publish() {
    local response state
    response=$(call POST "${API}/v2/${ITEM}:publish" \
        -H 'Content-Type: application/json' -d '{"publishType":"DEFAULT_PUBLISH"}')
    jq . <<<"$response"
    state=$(jq -r '.state // empty' <<<"$response")
    echo "- Submission state: **${state:-unknown}**" >>"$SUMMARY"
    if jq -e '(.warningInfo.warnings // []) | length > 0' <<<"$response" >/dev/null; then
        echo "::warning::Store returned publish warnings; see the log above."
    fi
    case $state in
        REJECTED|CANCELLED) echo "::error::Submission state is ${state}" >&2; return 1 ;;
    esac
}

case ${1:-} in
    status) cmd_status ;;
    upload) shift; cmd_upload "$@" ;;
    publish) cmd_publish ;;
    *) echo "usage: $0 status | upload <zip> | publish" >&2; exit 2 ;;
esac
