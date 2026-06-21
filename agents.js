/**
 * agents.js — Piper AI
 * Multi-agent mode (Planner → Coder → Reviewer)
 * Auto-fix loop (AI自己テスト・修正モード)
 */

'use strict';

// ─── State ───────────────────────────────────────────────────────────────────

let _autofixRunning = false;
let _autofixStop    = false;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function _setChip(id, status) {
    const chip = document.getElementById(id);
    if (!chip) return;
    chip.classList.remove('chip-idle', 'chip-running', 'chip-done', 'chip-error');
    chip.classList.add('chip-' + status);
    const dot = chip.querySelector('.agent-status-dot');
    if (dot) {
        dot.classList.remove('dot-idle', 'dot-running', 'dot-done', 'dot-error');
        dot.classList.add('dot-' + status);
    }
}

function _resetChips() {
    ['agent-planner-chip', 'agent-coder-chip', 'agent-reviewer-chip'].forEach(id => _setChip(id, 'idle'));
}

function _showAgentBar(show) {
    document.getElementById('agent-status-bar')?.classList.toggle('hidden', !show);
}

function _showAutofixBar(show) {
    document.getElementById('autofix-status-bar')?.classList.toggle('hidden', !show);
}

function _setAutofixLabel(text) {
    const el = document.getElementById('autofix-label');
    if (el) el.textContent = text;
}

function _setAutofixLoop(n) {
    const el = document.getElementById('autofix-loop-count');
    if (el) el.textContent = 'ループ ' + n;
}

function _agentMsg(agentName, content) {
    if (typeof appendSystemMsg === 'function') {
        appendSystemMsg(`[${agentName}] ${content}`);
    }
}

// Grab the current project's code as a single text summary
function _getCodeSummary() {
    try {
        const proj = typeof getProj === 'function' ? getProj() : null;
        if (!proj || !proj.files) return '(コードなし)';
        return proj.files.map(f => `--- ${f.name} ---\n${f.content}`).join('\n\n');
    } catch {
        return '(コード取得失敗)';
    }
}

// Apply files returned by AI (re-use app.js's parseFiles + applyFiles)
async function _applyAICode(response) {
    if (typeof parseFiles === 'function' && typeof applyFiles === 'function') {
        const parsed = parseFiles(response);
        if (parsed.length) await applyFiles(parsed, response);
    }
}

// ─── Multi-Agent Mode ─────────────────────────────────────────────────────────

/**
 * runMultiAgentMode(task)
 * Sequential: Planner → Coder → Reviewer
 * Called from app.js when user clicks "マルチエージェント開始"
 */
async function runMultiAgentMode(task) {
    if (!task || !task.trim()) {
        if (typeof toast === 'function') toast('タスクを入力してください', 'error');
        return;
    }

    _showAgentBar(true);
    _resetChips();

    // ── Phase 1: Planner ──────────────────────────────────────────────────
    _setChip('agent-planner-chip', 'running');
    _agentMsg('Planner', `タスク分析中: "${task}"`);

    let plan = '';
    try {
        plan = await callAI([
            {
                role: 'system',
                content:
                    'あなたはソフトウェアプロジェクトの設計担当エージェント(Planner)です。\n' +
                    'ユーザーのタスクを受け取り、実装に必要なステップを番号付きリストで簡潔に出力してください。\n' +
                    'コードは書かないこと。計画のみを出力してください。',
            },
            { role: 'user', content: `タスク: ${task}\n\n現在のコード:\n${_getCodeSummary()}` },
        ]);
        _setChip('agent-planner-chip', 'done');
        _agentMsg('Planner', '計画完了:\n' + plan.slice(0, 400) + (plan.length > 400 ? '…' : ''));
    } catch (err) {
        _setChip('agent-planner-chip', 'error');
        _agentMsg('Planner', 'エラー: ' + err.message);
        _showAgentBar(false);
        return;
    }

    // ── Phase 2: Coder ────────────────────────────────────────────────────
    _setChip('agent-coder-chip', 'running');
    _agentMsg('Coder', '計画に基づいてコードを実装中...');

    let coderOutput = '';
    try {
        coderOutput = await callAI([
            {
                role: 'system',
                content:
                    'あなたはコード実装担当エージェント(Coder)です。\n' +
                    'Plannerが作成した計画を受け取り、その計画を忠実に実装してください。\n' +
                    'ファイルを出力する場合は必ず以下の形式を使用してください:\n' +
                    '```filename.ext\n(コード内容)\n```\n' +
                    '既存のファイルを修正する場合も同じ形式で完全なファイル内容を出力してください。',
            },
            {
                role: 'user',
                content:
                    `実装計画:\n${plan}\n\n` +
                    `元のタスク: ${task}\n\n` +
                    `現在のコード:\n${_getCodeSummary()}`,
            },
        ]);
        _setChip('agent-coder-chip', 'done');
        _agentMsg('Coder', 'コード実装完了');
        await _applyAICode(coderOutput);
    } catch (err) {
        _setChip('agent-coder-chip', 'error');
        _agentMsg('Coder', 'エラー: ' + err.message);
        _showAgentBar(false);
        return;
    }

    // ── Phase 3: Reviewer ─────────────────────────────────────────────────
    _setChip('agent-reviewer-chip', 'running');
    _agentMsg('Reviewer', 'コードレビュー・品質チェック中...');

    let reviewOutput = '';
    try {
        reviewOutput = await callAI([
            {
                role: 'system',
                content:
                    'あなたはコードレビュー担当エージェント(Reviewer)です。\n' +
                    'Coderが実装したコードをレビューし、以下の観点でフィードバックしてください:\n' +
                    '1. バグや論理的なエラー\n' +
                    '2. セキュリティ上の問題\n' +
                    '3. パフォーマンスの改善点\n' +
                    '4. コードの可読性\n\n' +
                    '問題が見つかった場合は修正コードも出力してください（形式: ```filename.ext\n...\n```）。\n' +
                    '問題がなければ「✅ レビュー合格」とだけ出力してください。',
            },
            {
                role: 'user',
                content:
                    `元のタスク: ${task}\n\n` +
                    `Plannerの計画:\n${plan}\n\n` +
                    `Coderの実装:\n${coderOutput}`,
            },
        ]);
        _setChip('agent-reviewer-chip', 'done');
        _agentMsg('Reviewer', reviewOutput.slice(0, 600) + (reviewOutput.length > 600 ? '…' : ''));
        if (!reviewOutput.includes('✅')) {
            await _applyAICode(reviewOutput);
        }
    } catch (err) {
        _setChip('agent-reviewer-chip', 'error');
        _agentMsg('Reviewer', 'エラー: ' + err.message);
    }

    if (typeof toast === 'function') toast('マルチエージェント完了', 'success');
    setTimeout(() => { _showAgentBar(false); _resetChips(); }, 4000);
}

// ─── Auto-Fix Loop ────────────────────────────────────────────────────────────

/**
 * runAutoFixLoop(maxLoops, focus)
 * AI自己テスト・修正モード
 * Iteratively asks AI to find and fix issues in the current code.
 * Called from app.js when user confirms autofix modal.
 */
async function runAutoFixLoop(maxLoops, focus) {
    if (_autofixRunning) {
        if (typeof toast === 'function') toast('すでに実行中です', 'error');
        return;
    }

    _autofixRunning = true;
    _autofixStop    = false;
    maxLoops        = Math.max(1, Math.min(8, maxLoops || 3));

    _showAutofixBar(true);
    _setAutofixLabel('AI自己テスト・修正中...');
    _setAutofixLoop(0);

    // Wire up the stop button (this run only)
    const stopBtn = document.getElementById('autofix-stop-btn');
    const stopHandler = () => { _autofixStop = true; };
    stopBtn?.addEventListener('click', stopHandler, { once: true });

    const focusNote = focus ? `\n特に以下に注目してください: ${focus}` : '';

    for (let loop = 1; loop <= maxLoops; loop++) {
        if (_autofixStop) {
            _agentMsg('AutoFix', '停止しました（ユーザー操作）');
            break;
        }

        _setAutofixLoop(loop);
        _setAutofixLabel(`ループ ${loop}/${maxLoops} — 問題を検出中...`);
        _agentMsg('AutoFix', `ループ ${loop}/${maxLoops} 開始`);

        const code = _getCodeSummary();

        let analysisResult = '';
        try {
            analysisResult = await callAI([
                {
                    role: 'system',
                    content:
                        'あなたはコード品質改善AIです。与えられたコードを分析し、' +
                        'バグ・エラー・非効率な箇所・セキュリティリスクを検出してください。' +
                        '問題が見つかれば修正済みコードを ```ファイル名.拡張子\n...\n``` 形式で出力してください。' +
                        '何も問題がなければ「✅ 問題なし」とだけ出力してください。' +
                        focusNote,
                },
                { role: 'user', content: `コード:\n${code}` },
            ]);
        } catch (err) {
            _agentMsg('AutoFix', 'AI呼び出しエラー: ' + err.message);
            break;
        }

        if (_autofixStop) {
            _agentMsg('AutoFix', '停止しました（ユーザー操作）');
            break;
        }

        const noIssue =
            analysisResult.includes('✅') ||
            analysisResult.trim().toLowerCase().includes('問題なし') ||
            analysisResult.trim().toLowerCase().includes('no issue');

        if (noIssue) {
            _agentMsg('AutoFix', `ループ ${loop}: 問題なし — 修正完了`);
            break;
        }

        _setAutofixLabel(`ループ ${loop}/${maxLoops} — 修正を適用中...`);
        _agentMsg('AutoFix', `ループ ${loop}: 問題を検出 — 修正適用中...`);

        try {
            await _applyAICode(analysisResult);
            _agentMsg('AutoFix', `ループ ${loop}: 修正適用完了`);
        } catch (err) {
            _agentMsg('AutoFix', 'コード適用エラー: ' + err.message);
            break;
        }

        // Small delay between loops
        await new Promise(r => setTimeout(r, 600));
    }

    _autofixRunning = false;
    _autofixStop    = false;
    _setAutofixLabel('完了');

    if (typeof toast === 'function') toast('AI自己修正ループ完了', 'success');
    setTimeout(() => { _showAutofixBar(false); }, 3000);
}

// ─── Modal wiring (supplemental — app.js may already cover some) ──────────────
// Run after DOM ready. Handles IDs that app.js might miss due to name mismatch.

document.addEventListener('DOMContentLoaded', () => {
    // autofix-start (#autofix-start in HTML, app.js looks for #autofix-start-btn)
    const afStart = document.getElementById('autofix-start');
    afStart?.addEventListener('click', () => {
        const maxLoops = parseInt(document.getElementById('autofix-max-loops')?.value) || 3;
        const focus    = document.getElementById('autofix-focus-input')?.value.trim() || '';
        if (typeof closeModal === 'function') closeModal('autofix-modal');
        runAutoFixLoop(maxLoops, focus);
    });

    // autofix-cancel-modal
    document.getElementById('autofix-cancel-modal')?.addEventListener('click', () => {
        if (typeof closeModal === 'function') closeModal('autofix-modal');
    });

    // autofix max-loops slider → display sync
    const loopsSlider = document.getElementById('autofix-max-loops');
    const loopsDisplay = document.getElementById('autofix-loops-display');
    loopsSlider?.addEventListener('input', () => {
        if (loopsDisplay) loopsDisplay.textContent = loopsSlider.value;
    });

    // multi-agent start
    const maStart = document.getElementById('multi-agent-start');
    maStart?.addEventListener('click', () => {
        const task = document.getElementById('multi-agent-task-input')?.value.trim() || '';
        if (typeof closeModal === 'function') closeModal('multi-agent-modal');
        runMultiAgentMode(task);
    });

    // multi-agent cancel
    document.getElementById('multi-agent-cancel')?.addEventListener('click', () => {
        if (typeof closeModal === 'function') closeModal('multi-agent-modal');
    });
    document.getElementById('multi-agent-close')?.addEventListener('click', () => {
        if (typeof closeModal === 'function') closeModal('multi-agent-modal');
    });
});
