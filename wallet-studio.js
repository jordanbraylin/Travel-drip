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
    pendingCount: rows.filter(row => ["pending", "processing"].includes(row.status)).length,
    pendingCents: rows.filter(row => ["pending", "processing"].includes(row.status)).reduce((sum,row)=>sum+money(row.amountCents),0)
  };
}

function walletNode(tag, className = "", text = "") {
  const node = document.createElement(tag); node.className = className; node.textContent = text; return node;
}
function walletIcon(name) { const icon = walletNode("i"); icon.dataset.lucide = name; icon.setAttribute("aria-hidden", "true"); return icon; }
function walletSun() {
  const node = walletNode("span", "wallet-sun"); node.setAttribute("aria-hidden", "true");
  node.innerHTML = '<svg viewBox="0 0 120 94" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M30 56a30 30 0 0 1 60 0" fill="currentColor"/><path d="M7 59h106M22 70h76M35 81h50M60 3v13M38 7l5 13M20 19l10 10M8 37l14 5M82 7l-5 13M100 19L90 29M112 37l-14 5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
  return node;
}
function initializeWalletStudio() {
  const panel = document.querySelector("#walletPanel");
  if (!panel || panel.querySelector("#walletStudioOverview")) return;
  panel.classList.add("wallet-studio");
  const heading = panel.querySelector(".section-heading"); heading.classList.add("wallet-approved-heading");
  const subtitle = walletNode("p", "wallet-subtitle", "Your trip money, together."); heading.querySelector("h2").after(subtitle);
  const picker = walletNode("select", "wallet-trip-picker"); picker.id = "walletStudioTripPicker"; picker.setAttribute("aria-label", "Choose wallet trip");
  picker.addEventListener("change", () => selectAccountTrip(picker.value)); heading.append(picker);
  const account = walletNode("button", "wallet-approved-account", ""); account.type = "button"; account.setAttribute("aria-label", "Open account settings"); account.addEventListener("click", () => navigateSafely("adminPanel", {updateHistory:true})); heading.append(account);
  const context = walletNode("div", "wallet-studio-context"); context.append(walletIcon("map-pin"), walletNode("span")); context.id = "walletStudioContext"; heading.after(context);
  const overview = walletNode("div", "wallet-studio-overview"); overview.id = "walletStudioOverview"; context.after(overview);
  const card = panel.querySelector("#journeyWalletCard");
  const name = card.querySelector("#journeyCardNumber"), cardStatus = card.querySelector("#journeyCardStatus");
  const balance = panel.querySelector("#tripAvailableBalance");
  card.replaceChildren(name, balance, walletNode("span", "wallet-available-label", "Available balance"), walletSun());
  const footer = walletNode("div", "wallet-card-footer"); footer.append(walletNode("em", "", "USD · Group trip funds"), walletIcon("wallet")); footer.id = "walletStudioCardFooter"; card.append(footer);
  // Preserve legacy IDs and provider status without presenting a bank card as issued.
  const legacy = walletNode("div", "wallet-studio-legacy"); legacy.hidden = true;
  legacy.append(cardStatus, panel.querySelector(".wallet-redesign-shell")); panel.append(legacy);
  const contributions = panel.querySelector("#journeyWalletContributions");
  const total = contributions.querySelector("#journeyContributionTotal"), note = contributions.querySelector("#journeyContributionNote");
  contributions.replaceChildren(walletNode("h3", "", "Trip contributions"), total);
  const progress = walletNode("div", "wallet-goal-row"); progress.innerHTML = '<div class="wallet-goal-track"><i></i></div><span id="walletGoalPercent">—</span>'; contributions.append(progress);
  const people = walletNode("div", "wallet-goal-people");
  const bubbles = walletNode("div", "coastal-member-bubbles"); bubbles.setAttribute("aria-label", "Friends on this trip"); bubbles.setAttribute("role", "group");
  const remainder = walletNode("p"); remainder.id = "walletGoalRemaining"; people.append(bubbles, remainder); contributions.append(people);
  const buttons = walletNode("div", "wallet-contribution-actions");
  const add = panel.querySelector('[data-wallet-action="Add Funds"]'); add.textContent = "Add funds";
  const request = panel.querySelector('[data-wallet-action="Request Payment"]'); request.textContent = "Request contribution";
  buttons.append(add, request); contributions.append(buttons);
  const status = walletNode("p", "wallet-studio-status"); status.id = "walletStudioStatus"; status.setAttribute("role", "status"); contributions.append(status);
  legacy.append(note);
  overview.append(card, contributions);
  const actions = panel.querySelector(".wallet-smart-actions"); actions.setAttribute("aria-label", "Manage your trip money");
  const actionButtons = Array.from(actions.querySelectorAll("button"));
  const split = actionButtons.find(b => b.hasAttribute("data-workspace-action"));
  const activity = actionButtons.find(b => b.textContent.includes("Recent activity"));
  const refunds = actionButtons.find(b => b.textContent.includes("Refunds"));
  const cardButton = panel.querySelector("#walletHeaderVirtualCardButton");
  for (const [button, label, icon] of [[split, "Split a check", "users"], [activity, "Activity", "list"], [refunds, "Refunds", "rotate-ccw"], [cardButton, "Card access", "credit-card"]]) {
    button.replaceChildren(walletIcon(icon), walletNode("span", "", label)); actions.append(button);
  }
  const metrics = walletNode("section", "wallet-studio-metrics"); metrics.setAttribute("aria-label", "Your contribution summary");
  for (const [id, label, icon] of [["walletStudioOwn", "Your contributions", "database"], ["walletStudioPending", "Pending contributions", "clock"], ["walletStudioRefundable", "Refundable funds", "rotate-ccw"]]) {
    const tile = walletNode("article"); const value = walletNode("strong", "", "—"); value.id = id;
    tile.append(walletIcon(icon), walletNode("span", "", label), value); metrics.append(tile);
  }
  actions.after(metrics);
  const desk = walletNode("div", "wallet-studio-desk"); metrics.after(desk);
  const splitter = panel.querySelector("#walletInlineSplitter"); desk.append(splitter); initializeApprovedWalletSplit(splitter);
  const history = walletNode("section", "wallet-studio-history"); history.id = "walletStudioHistory"; history.setAttribute("aria-label", "Contribution activity");
  history.append(walletNode("h3", "", "Recent activity"));
  const ledger = panel.querySelector("#sharedWalletLedger"); legacy.append(panel.querySelector(".wallet-ledger-meta")); history.append(ledger);
  const all = walletNode("button", "wallet-view-activity", "View all activity"); all.type = "button";
  all.addEventListener("click", () => { const dialog = document.createElement("dialog"); dialog.className = "wallet-activity-dialog joy-dialog"; dialog.dataset.walletAccount = state.session?.user?.id || ""; dialog.dataset.walletTrip = state.accountData.activeTrip?.id || ""; dialog.setAttribute("aria-label", "All contribution activity"); const close = walletNode("button", "", "Close"); close.type = "button"; close.addEventListener("click", () => dialog.close()); dialog.append(walletNode("h2", "", "All contribution activity"), close, ledger.cloneNode(true)); dialog.querySelector('[id="sharedWalletLedger"]').removeAttribute("id"); dialog.addEventListener("close", () => dialog.remove(), {once:true}); document.body.append(dialog); dialog.showModal(); });
  history.append(all); desk.append(history);
  activity.addEventListener("click", () => { history.scrollIntoView({block:"center",behavior:"smooth"}); history.tabIndex = -1; history.focus({preventScroll:true}); });
  split.addEventListener("click", () => splitter.querySelector('[name="total"]').focus({preventScroll:true}));
  const operationSummary = panel.querySelector(".wallet-operations-panel")?.closest("details")?.querySelector("summary");
  if (operationSummary) operationSummary.textContent = "Funding, reminders & planning target";
  const payments = document.querySelector('#adminPanel [data-settings-panel="payments"]');
  if (payments) {
    const funding = panel.querySelector('.wallet-operations-panel')?.closest('details');
    if (funding) { funding.id = 'walletFundingSettings'; payments.append(funding); }
    const card = document.querySelector('#virtualCard');
    if (card) { const wrapper = card.closest('details') || card; wrapper.removeAttribute('data-route-support'); card.removeAttribute('data-route-support'); payments.append(wrapper); }
    for (const [button, focus] of [[add,'funds'],[request,'request'],[cardButton,'card']]) button.addEventListener('click', event => { event.stopImmediatePropagation(); openWalletPaymentSettings(focus); });
    payments.querySelectorAll('.settings-row').forEach(row => { if (row.querySelector('strong')?.textContent === 'Virtual card controls') { const button = row.querySelector('button'); button.removeAttribute('data-target'); button.addEventListener('click',()=>openWalletPaymentSettings('card')); } });
  }
  renderWalletStudio(); window.lucide?.createIcons({root:panel});
}

function renderWalletStudio() {
  const context = document.querySelector("#walletStudioContext"); if (!context) return;
  const trip = state.accountData.activeTrip, access = state.walletAccess;
  const valid = Boolean(trip && access.tripId === trip.id && access.status === "ready");
  const members = (state.accountData.records?.trip_members || []).filter(m => !m.status || m.status === "active");
  context.querySelector("span").textContent = trip ? [trip.title || "Your trip", tripWorkspaceDates(trip), `${members.length || state.accountData.counts?.members || 1} ${(members.length || state.accountData.counts?.members || 1) === 1 ? "traveler" : "travelers"}`].filter(Boolean).join(" · ") : "Choose or create a trip to manage its funds.";
  const picker = document.querySelector("#walletStudioTripPicker");
  const trips = state.accountData.trips || [];
  if (picker.dataset.tripList !== JSON.stringify(trips.map(t => [t.id, t.title]))) { picker.replaceChildren(...(trips.length ? trips : [{id:"",title:"Choose a trip"}]).map(t => { const o = document.createElement("option"); o.value = t.id; o.textContent = t.title || "Untitled trip"; return o; })); picker.dataset.tripList = JSON.stringify(trips.map(t => [t.id,t.title])); }
  picker.value = trip?.id || "";
  const own = walletPersonalSnapshot(access, state.session?.user?.id, trip?.id);
  const account = document.querySelector(".wallet-approved-account"); if(account) account.textContent = (state.session?.user?.user_metadata?.full_name || "Account").split(/\s+/).map(n=>n[0]).slice(0,2).join("").toUpperCase();
  document.querySelector("#walletStudioCardFooter em").textContent = `${access.wallet?.currency || trip?.currency || "USD"} · Group trip funds`;
  const fmt = cents => formatWalletMoney(cents, access.wallet?.currency || trip?.currency || "USD");
  document.querySelector("#walletStudioOwn").textContent = own ? fmt(own.confirmedCents) : "—";
  document.querySelector("#walletStudioRefundable").textContent = own ? fmt(own.refundableCents) : "—";
  document.querySelector("#walletStudioPending").textContent = own ? fmt(own.pendingCents) : "—";
  const status = document.querySelector("#walletStudioStatus");
  status.textContent = access.status === "loading" ? "Checking your wallet…" : !valid ? "Select a trip to load its wallet." : access.contributionVisibility === "restricted" ? "Financial details are restricted to authorized finance roles." : access.fundingAvailable === false ? "Adding funds is unavailable while secure payment setup is completed." : access.canContribute ? "Only confirmed deposits count toward your balance." : "This trip is not accepting contributions.";
  document.querySelector("#journeyCardNumber").textContent = valid && access.wallet ? access.wallet.displayName || "Trip funds" : "Your trip funds";
  const canView = valid && access.wallet && access.contributionVisibility !== "restricted";
  const amount = canView ? access.wallet.totalContributionsCents || 0 : 0;
  const goal = canView && trip.currency === access.wallet.currency && Number.isSafeInteger(trip.budget_cents) && trip.budget_cents > 0 ? trip.budget_cents : 0;
  document.querySelector("#journeyContributionTotal").textContent = canView ? goal ? `${fmt(amount)} of ${fmt(goal)} goal` : `${fmt(amount)} contributed` : "Not connected";
  const percent = goal ? Math.min(100, Math.round(amount / goal * 100)) : 0;
  document.querySelector(".wallet-goal-track i").style.width = `${percent}%`;
  document.querySelector("#walletGoalPercent").textContent = goal ? `${percent}%` : "—";
  document.querySelector("#walletGoalRemaining").textContent = goal ? amount >= goal ? "Trip budget goal reached." : `${fmt(goal - amount)} left to reach your trip budget.` : "Set a trip budget to track your goal.";
  const key = `${state.session?.user?.id || ""}:${trip?.id || ""}:${members.map(m=>m.user_id).join(",")}`;
  const host = document.querySelector("#journeyWalletContributions");
  if (host.dataset.memberKey !== key) { host.dataset.memberKey = key; host.querySelector(".coastal-member-bubbles").replaceChildren(...members.slice(0,4).map(coastalMemberBubble)); if (members.length) void hydrateCoastalMembers(host,members.slice(0,4),state.session?.user?.id,trip?.id); }
  renderApprovedWalletParticipants(members, key);
  renderApprovedWalletActivity(access, valid);
}

function renderApprovedWalletActivity(access, valid) {
  const ledger = document.querySelector("#sharedWalletLedger"); if (!ledger) return;
  ledger.replaceChildren();
  if (!valid || access.contributionVisibility === "restricted") { ledger.append(walletNode("p", "wallet-ledger-empty", access.contributionVisibility === "restricted" ? "Your trip’s financial activity is restricted." : "Select a trip to see its contribution activity.")); return; }
  const rows = access.contributions || [];
  if (!rows.length) { ledger.append(walletNode("div", "wallet-ledger-empty", "No contributions yet. Confirmed deposits and pending payments will appear here.")); return; }
  for (const item of rows) {
    const row = walletNode("article", "wallet-activity-row"), copy = walletNode("div", "wallet-activity-copy"), amount = walletNode("div", "wallet-activity-amount");
    const completed = item.status === "completed";
    row.append(walletIcon(completed ? "database" : "user-round")); copy.append(walletNode("strong", "", `${item.memberName || "Trip member"}${completed ? " added funds" : "’s contribution"}`), walletNode("time", "", item.createdAt ? new Date(item.createdAt).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}) : "Date unavailable"));
    amount.append(walletNode("strong", "", formatWalletMoney(item.amountCents,item.currency || access.wallet.currency)), walletNode("span", "wallet-activity-badge", String(item.status || "pending").replaceAll("_"," ")));
    row.append(copy,amount); ledger.append(row);
  }
  window.lucide?.createIcons({root:ledger});
}

function walletCustomSplit(total, entries) {
  const totalCents = calculateWalletSplit(total,1)[0];
  if (!entries.length || entries.length > 50) throw new Error("Choose between 1 and 50 people.");
  const amounts = entries.map(value => { if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(String(value))) throw new Error("Enter each person’s share with up to two decimal places."); return Math.round(Number(value) * 100); });
  if (amounts.reduce((sum,value)=>sum+value,0) !== totalCents) throw new Error("Custom shares must add up to the total check.");
  return amounts;
}
let walletApprovedSplit = null;
function initializeApprovedWalletSplit(section) {
  section.replaceChildren(walletNode("h3", "", "Split a check"), walletNode("p", "wallet-split-caption", "Meals, rides, activities—shared fairly."));
  const modes = walletNode("div", "wallet-split-modes"); modes.setAttribute("aria-label","Split method");
  for (const [mode,label] of [["equal","Equal split"],["custom","Custom split"]]) { const b=walletNode("button","",label); b.type="button"; b.dataset.splitMode=mode; b.setAttribute("aria-pressed",String(mode==="equal")); b.addEventListener("click",()=>{walletApprovedSplit.mode=mode; modes.querySelectorAll("button").forEach(n=>n.setAttribute("aria-pressed",String(n===b))); renderApprovedCustomShares(); calculateApprovedWalletSplit();}); modes.append(b); }
  const form = walletNode("form"); form.id="walletSplitForm";
  form.innerHTML='<div class="wallet-split-fields"><label>Total<input name="total" type="number" min="0.01" max="9999999.99" step="0.01" inputmode="decimal" placeholder="0.00" required></label><label>Currency<select name="currency"><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option></select></label></div><div id="walletSplitPeople" class="wallet-split-people" aria-label="People sharing this check"></div><div id="walletCustomShares"></div><button class="wallet-split-summary" type="submit">Calculate split</button><div id="walletSplitResult" role="status" aria-live="polite"></div><p class="wallet-calculation-note">Calculation only. No money is moved or payment request sent.</p>';
  form.addEventListener("submit",e=>{e.preventDefault();calculateApprovedWalletSplit(true);});
  form.addEventListener("input",()=>calculateApprovedWalletSplit()); form.addEventListener("change",()=>calculateApprovedWalletSplit());
  section.append(modes,form); walletApprovedSplit={key:"",mode:"equal",members:[]};
}
function renderApprovedWalletParticipants(members,key) {
  if (!walletApprovedSplit || walletApprovedSplit.key===key) return;
  walletApprovedSplit={key,mode:"equal",members};
  const form=document.querySelector("#walletSplitForm"); form.reset(); form.querySelector("#walletCustomShares").replaceChildren(); form.querySelector("#walletSplitResult").replaceChildren();
  document.querySelectorAll("#walletInlineSplitter [data-split-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.splitMode==="equal")));
  const people=form.querySelector("#walletSplitPeople"); people.replaceChildren();
  if (members.length) members.slice(0,50).forEach((m,index)=>{
    const label=walletNode("label","wallet-split-person"), box=document.createElement("input"); box.type="checkbox"; box.checked=true; box.value=m.user_id || String(index); box.dataset.walletPerson="";
    const name=m.display_name || m.full_name || (m.user_id===state.session?.user?.id ? state.session.user.user_metadata?.full_name || "You" : (state.walletAccess.contributions || []).find(c=>c.userId===m.user_id)?.memberName) || `Traveler ${index+1}`;
    box.dataset.personName=name; label.append(coastalMemberBubble(m,index),box,walletNode("span","",name.split(" ")[0])); people.append(label);
    box.addEventListener("change",()=>{renderApprovedCustomShares();calculateApprovedWalletSplit();});
  });
  else { const label=walletNode("label","wallet-person-count","People"); const input=document.createElement("input"); input.type="number";input.name="people";input.min="1";input.max="50";input.value="2";input.addEventListener("input",()=>{renderApprovedCustomShares();calculateApprovedWalletSplit();});label.append(input);people.append(label); }
  renderApprovedCustomShares();calculateApprovedWalletSplit();window.lucide?.createIcons({root:people});
}
function approvedWalletSelectedPeople() {
  const form=document.querySelector("#walletSplitForm");
  if (walletApprovedSplit.members.length) return Array.from(form.querySelectorAll("[data-wallet-person]:checked")).map(n=>({id:n.value,name:n.dataset.personName}));
  const count=Number(form.elements.people.value); return Number.isInteger(count)&&count>0&&count<=50 ? Array.from({length:count},(_,i)=>({id:String(i),name:`Person ${i+1}`})) : [];
}
function renderApprovedCustomShares() {
  const host=document.querySelector("#walletCustomShares"), old=new Map(Array.from(host.querySelectorAll("input")).map(i=>[i.dataset.personId,i.value])); host.replaceChildren();
  if(walletApprovedSplit.mode!=="custom")return;
  for(const person of approvedWalletSelectedPeople()){const label=walletNode("label","",person.name);const input=document.createElement("input");input.type="number";input.min="0";input.max="9999999.99";input.step="0.01";input.inputMode="decimal";input.placeholder="0.00";input.dataset.personId=person.id;input.value=old.get(person.id)||"";label.append(input);host.append(label);}
}
function calculateApprovedWalletSplit(showError=false) {
  if(!walletApprovedSplit)return;
  const form=document.querySelector("#walletSplitForm"), result=form.querySelector("#walletSplitResult"), button=form.querySelector(".wallet-split-summary"); result.replaceChildren();
  try {
    const people=approvedWalletSelectedPeople();
    const shares=walletApprovedSplit.mode==="custom" ? walletCustomSplit(form.elements.total.value,Array.from(form.querySelectorAll("#walletCustomShares input")).map(n=>n.value)) : calculateWalletSplit(form.elements.total.value,people.length);
    const fmt=cents=>formatWalletMoney(cents,form.elements.currency.value);
    button.textContent=walletApprovedSplit.mode==="equal" && shares.every(v=>v===shares[0]) ? `${fmt(shares[0])} each · ${shares.length} ${shares.length===1?"person":"people"}` : `${fmt(shares.reduce((s,v)=>s+v,0))} · ${shares.length} ${shares.length===1?"share":"shares"}`;
    if(showError || !shares.every(v=>v===shares[0]) || walletApprovedSplit.mode==="custom")shares.forEach((v,i)=>result.append(walletNode("p","",`${people[i].name}: ${fmt(v)}`)));
  }catch(error){button.textContent="Calculate split";if(showError)result.textContent=error.message;}
}

function showWalletRefundDetails() {
  const access = state.walletAccess;
  const own = walletPersonalSnapshot(access, state.session?.user?.id, state.accountData.activeTrip?.id);
  const lines = [own ? `Your recorded refundable funds: ${formatWalletMoney(own.refundableCents, own.currency)}.` : "Select a trip with permission to view your refundable funds."];
  lines.push(access.fundingAvailable === false
    ? "Refund processing is unavailable while payment-provider setup is incomplete. No refund request has been created."
    : "Refund eligibility depends on confirmed payments and booking commitments. No money is moved by viewing this summary.");
  for(const refund of access.refunds||[])lines.push(`${formatWalletMoney(refund.amount_cents,refund.currency)} refund · ${refund.status} · ${new Date(refund.created_at).toLocaleDateString()}`);
  lines.push("Each traveler’s funds remain tied to their own contributions. The bill splitter does not create deposits or refunds.");
  const pending=(access.refunds||[]).find(r=>['submitting','pending','requires_action'].includes(r.status));
  joyDialog("Refunds & unused funds", lines,pending?{label:'Check pending refund',run:()=>{
    state.pendingWalletPayment=null;state.pendingSecureAction={type:'retry_refund',refundId:pending.id};document.querySelector('#walletRefundFields').hidden=true;document.querySelector('#walletVerifyError').textContent='';document.querySelector('#pinSummary').textContent='Enter your account password to check and retry this same refund safely.';document.querySelector('#walletPin').value='';document.querySelector('#pinDialog').showModal();
  }}:undefined);
}

function openWalletPaymentSettings(focus = 'funds') {
  navigateSafely('adminPanel', {updateHistory:true,settingsFocus:'payments'});
  renderWalletAccess();
  const target = document.querySelector(focus === 'card' ? '#virtualCard' : focus === 'request' ? '#paymentRequestForm' : '#fundsForm');
  const details = target?.closest('details'); if (details) details.open = true;
  (target?.hidden ? document.querySelector('#walletMessage') : target)?.scrollIntoView({block:'center',behavior:'smooth'});
  if (focus === 'request' && target?.hidden && document.querySelector('#walletMessage')) document.querySelector('#walletMessage').textContent = 'Only a trip wallet administrator can create payment reminders.';
}
