// Expense approval: the summary line above the claim, from the claim the page hands over (window.claimReview).
export function initApproval() {
  const claim = window.claimReview;
  const summary = document.getElementById('approval-summary');
  if (!claim || !summary) return;
  summary.textContent = `${claim.claimant} claims ${claim.amount} for ${claim.merchant}.`;
}
