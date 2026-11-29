/* A single wallet workspace, using the existing permission-checked controls. */
function walletPersonalSnapshot(access, userId, tripId) {
  if (!userId || !tripId || access.status !== "ready" || access.tripId !== tripId || !access.wallet || access.contributionVisibility === "restricted") return null;
  const currency = access.wallet.currency;
  const rows = (access.contributions || []).filter(row => row.userId === userId && (!row.currency || row.currency === currency));
  const money = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  return {
    currency,
    confirmedCents: rows.filter(row => row.status === "completed").reduce((sum, row) => sum + money(row.amountCents), 0),
    refundableCents: rows.reduce((sum, row) => sum + money(row.refundableCents), 0),
    pendingCount: rows.filter(row => ["pending", "processing"].includes(row.status)).length
  };
}

function initializeWalletStudio() {
  const panel = document.querySelector("#walletPanel");
  if (!panel || panel.querySelector("#walletStudioOverview")) return;
  panel.classList.add("wallet-studio");
  const make = (tag, className, text) => { const node = document.createElement(tag); node.className = className; if (text) node.textContent = text; return node; };
  const context = make("p", "wallet-studio-context"); context.id = "walletStudioContext";
  panel.querySelector(".section-heading").after(context);
  const overview = make("div", "wallet-studio-overview"); overview.id = "walletStudioOverview";
  context.after(overview);
  overview.append(panel.querySelector("#journeyWalletCard"));
  const totals = make("div", "wallet-studio-totals");
  totals.append(panel.querySelector(".wallet-redesign-shell"), panel.querySelector("#journeyWalletContributions"));
  overview.append(totals);
  const status = make("p", "wallet-studio-status"); status.id = "walletStudioStatus"; status.setAttribute("role", "status");
  overview.after(status);
  const metrics = make("section", "wallet-studio-metrics"); metrics.setAttribute("aria-label", "Your contribution summary");
  for (const [id, label, note] of [
    ["walletStudioOwn", "Your confirmed contributions", "Completed deposits in the displayed history"],
    ["walletStudioRefundable", "Your refundable funds", "Eligibility shown by the payment provider"],
    ["walletStudioPending", "Your pending deposits", "Not included in available funds"]
  ]) {
    const tile = make("article", ""); const value = make("strong", "", "—"); value.id = id;
    tile.append(make("span", "", label), value, make("small", "", note)); metrics.append(tile);
  }
  panel.querySelector(".wallet-smart-actions").after(metrics);
  const desk = make("div", "wallet-studio-desk"); metrics.after(desk);
  desk.append(panel.querySelector("#walletInlineSplitter"));
  const history = make("section", "wallet-studio-history"); history.id = "walletStudioHistory"; history.setAttribute("aria-label", "Contribution activity");
  history.append(make("h3", "", "Contribution activity"));
  for (const selector of [".wallet-ledger-meta", "#sharedWalletLedger"]) { const node = panel.querySelector(selector); if (node) history.append(node); }
  desk.append(history);
  const tips = make("details", "wallet-studio-guide");
  tips.append(make("summary", "", "Make the most of your trip wallet"));
  const grid = make("div", "wallet-studio-guide-grid");
  for (const [title, copy] of [
    ["Plan together", "Use the per-person planning target to agree on a budget before adding funds."],
    ["Split fairly", "Divide a meal, taxi, or activity into exact shares. The calculator does not move money."],
    ["Keep track", "Review completed and pending contributions. Trip admins can create payment reminders."],
    ["Stay in control", "Check refundable funds and card access. Payments and cards depend on provider availability."]
  ]) { const item = make("article", ""); item.append(make("h4", "", title), make("p", "", copy)); grid.append(item); }
  tips.append(grid); desk.after(tips);
  const operationDetails = panel.querySelector(".wallet-operations-panel")?.closest("details");
  const summary = operationDetails?.querySelector("summary"); if (summary) summary.textContent = "Add funds, planning target & payment reminders";
  const actions = panel.querySelector(".wallet-smart-actions");
  actions.setAttribute("aria-label", "Manage your trip money");
  const recent = Array.from(actions.querySelectorAll("button")).find(button => button.textContent.includes("Recent activity"));
  if (recent) recent.addEventListener("click", () => { history.scrollIntoView({ block: "center", behavior: "smooth" }); history.tabIndex = -1; history.focus({ preventScroll: true }); });
  renderWalletStudio();
}

function renderWalletStudio() {
  const context = document.querySelector("#walletStudioContext"); if (!context) return;
  const trip = state.accountData.activeTrip;
  const access = state.walletAccess;
  const valid = trip && access.tripId === trip.id && access.status === "ready";
  context.textContent = trip ? `${trip.title || "Your trip"}${trip.destination ? " · " + trip.destination : ""}` : "Choose or create a trip to manage its funds. The bill splitter is always available.";
  const status = document.querySelector("#walletStudioStatus");
  status.textContent = access.status === "loading" ? "Checking your wallet…" : !valid ? "Select a trip to load its wallet. No payment is made by opening this page." : access.fundingAvailable === false ? "Adding funds is temporarily unavailable while secure payment setup is completed. You can still plan and split costs." : access.canContribute ? "Secure checkout is available for this trip. Only confirmed deposits count toward the balance." : "This trip is not accepting contributions. You can still split costs and review the records you have permission to see.";
  if (valid && access.contributionVisibility === "restricted") status.textContent = "Your trip’s financial details are restricted to authorized finance roles.";
  const own = walletPersonalSnapshot(access, state.session?.user?.id, trip?.id);
  document.querySelector("#walletStudioOwn").textContent = own ? formatWalletMoney(own.confirmedCents, own.currency) : "—";
  document.querySelector("#walletStudioRefundable").textContent = own ? formatWalletMoney(own.refundableCents, own.currency) : "—";
  document.querySelector("#walletStudioPending").textContent = own ? String(own.pendingCount) : "—";
  const cardStatus = document.querySelector("#journeyCardStatus");
  if (valid && access.providerRequired && cardStatus) cardStatus.textContent = "No payment card issued";
}

function showWalletRefundDetails() {
  const access = state.walletAccess;
  const own = walletPersonalSnapshot(access, state.session?.user?.id, state.accountData.activeTrip?.id);
  const lines = [own ? `Your recorded refundable funds: ${formatWalletMoney(own.refundableCents, own.currency)}.` : "Select a trip with permission to view your refundable funds."];
  lines.push(access.providerRequired || access.fundingAvailable === false
    ? "Refund processing is unavailable while payment-provider setup is incomplete. No refund request has been created."
    : "Refund eligibility depends on confirmed payments and booking commitments. No money is moved by viewing this summary.");
  lines.push("Each traveler’s funds remain tied to their own contributions. The bill splitter does not create deposits or refunds.");
  joyDialog("Refunds & unused funds", lines);
}
