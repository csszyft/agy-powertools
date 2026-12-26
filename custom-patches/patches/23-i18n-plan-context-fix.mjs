import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_PLAN_CONTEXT_V1__ */';
const domAnchor = /  function domTranslation\(source, language, element, attribute\) \{(?:\r?\n    if \(officialHandles\(source, language\)\) return null;)?/;
const subscriptionHelpers = String.raw`  ${marker}
  function isSubscriptionPlan(element) {
    // Stop at the nearest relevant scope. A conversation can sit behind an account dialog.
    const development = '[data-testid="conversation-view"],[data-testid*="artifact"],[data-testid*="file-card"],[data-testid*="plan-mode"],[data-testid*="mode-picker"],[data-testid="agent-input-box"],.surface-composer-card';
    const account = '[data-testid*="account"],[data-testid*="billing"],[data-testid*="subscription"],[data-testid*="quota"],[data-testid*="credits"],[data-testid*="settings"],[aria-label="Settings"],[aria-label="Account"],[aria-label="设置"],[aria-label="账户"]';
    const scope = element?.closest?.(development + ',' + account);
    if (scope) return !scope.matches(development);
    // Only inspect local labels, never the text of an entire application or conversation.
    const hint = /\b(?:Your Plan|Account|Billing|Subscription|Quota|Credits|Pro|Ultra|Settings)\b|当前套餐|账户|账号|订阅|账单|额度|积分|設定|帳戶|訂閱|點數|设置/i;
    let node = element;
    for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
      const parent = node.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement || parent.matches?.('main,article')) break;
      for (const sibling of [node.previousElementSibling, node.nextElementSibling]) {
        if (!sibling || sibling.childElementCount > 1 || sibling.matches?.('section,article,aside,nav,[role="dialog"]')) continue;
        const label = sibling.textContent?.trim() || '';
        if (label.length <= 80 && hint.test(label)) return true;
      }
      if (parent.matches?.('[role="dialog"],dialog')) break;
    }
    return false;
  }
  function isPlanUiContext(element) {
    return isSubscriptionPlan(element)
      || Boolean(element?.closest?.('[data-testid*="plan-mode"],[data-testid*="mode-picker"],[data-testid*="artifact"],[data-testid*="file-card"]'));
  }`
const subscriptionGuard = String.raw`    // DOM context must stay outside the source-only translation cache.
    if (source === 'Plan' && (language === 'zh-CN' || language === 'zh-TW')
        && attribute !== 'aria-label' && customText(source) === undefined && isSubscriptionPlan(element)) {
      return language === 'zh-TW' ? tw('套餐') : '套餐';
    }`;

const scopeAnchor = /  const isBlockedByScope=\(trimmed,el,lang\)=>\(menuOnlyLabels\.has\(trimmed\)&&!el\?\.closest\?\.\(menuContext\)\)\|\|\(controlOnlyLabels\.has\(trimmed\)&&!el\?\.closest\?\.\((?:controlContext|controlScopeFor\(trimmed\))\)\)\|\|\(\(lang==='zh-CN'\|\|lang==='zh-TW'\)&&zhControlOnlyLabels\.has\(trimmed\)&&!el\?\.closest\?\.\(zhControlContext\)\);/;
const scopeReplacement = hit => hit.replace('!el?.closest?.(zhControlContext));', "!el?.closest?.(zhControlContext)&&!(trimmed==='Plan'&&isPlanUiContext(el)));");

function patchI18n(text) {
  if (!text.includes(marker) && !text.includes("['Plan','套餐']") && text.includes("['Plan','计划']")) {
    return superseded('Upstream no longer translates standalone Plan as a subscription');
  }
  return applyAnchorEdits(text, { marker, edits: [
    ['plan-default', "['Plan','套餐']", "['Plan','计划']"],
    ...(text.includes('zhControlOnlyLabels') ? [['plan-zh-scope', scopeAnchor, scopeReplacement]] : []),
    ['plan-dom-context', domAnchor, match => `${subscriptionHelpers}\n${match}\n${subscriptionGuard}`]
  ] });
}

export function apply(dir) {
  return applyModule(dir, [['lib/native-i18n.js', patchI18n]]);
}
