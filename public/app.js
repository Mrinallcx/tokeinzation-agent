const panel = document.querySelector("#panel");
const steps = [...document.querySelectorAll(".step")];

let assetTypes = [];
let selected = null;
let values = {};
let record = null;
let chain = null;

const $ = (html) => {
  const wrap = document.createElement("div");
  wrap.innerHTML = html.trim();
  return wrap.firstElementChild;
};

function setStep(n) {
  steps.forEach((el) => el.classList.toggle("is-on", Number(el.dataset.step) <= n));
}

function fieldMarkup(field) {
  const value = values[field.id] ?? "";
  if (field.type === "textarea") {
    return `<label>${field.label}<textarea name="${field.id}" placeholder="${field.placeholder}">${value}</textarea></label>`;
  }
  return `<label>${field.label}<input name="${field.id}" placeholder="${field.placeholder}" value="${value}"></label>`;
}

function renderChoose() {
  setStep(1);
  panel.replaceChildren();
  panel.append(
    $("<h2>Which asset do you want to tokenize?</h2>"),
    $("<p class='note'>The form changes with the asset type.</p>")
  );
  const grid = $("<div class='choices'></div>");
  for (const type of assetTypes) {
    const btn = $(`<button type="button" class="choice"><strong></strong><small></small></button>`);
    btn.querySelector("strong").textContent = type.name;
    btn.querySelector("small").textContent = type.summary;
    if (selected?.id === type.id) btn.classList.add("is-on");
    btn.addEventListener("click", () => {
      selected = type;
      values = {};
      renderForm();
    });
    grid.append(btn);
  }
  panel.append(grid);
}

function renderForm() {
  setStep(2);
  panel.replaceChildren();
  panel.append($(`<h2></h2>`));
  panel.querySelector("h2").textContent = `${selected.name} details`;
  const form = $("<form class='form'></form>");
  for (const field of selected.fields) {
    form.append($(fieldMarkup(field)));
  }
  const actions = $("<div class='actions'></div>");
  const back = $("<button type='button' class='btn btn-ghost'>Back</button>");
  const next = $("<button type='submit' class='btn btn-primary'>Continue to review</button>");
  back.addEventListener("click", renderChoose);
  actions.append(back, next);
  form.append(actions);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    values = Object.fromEntries(data.entries());
    renderReview();
  });
  panel.append(form);
}

function renderReview() {
  setStep(3);
  panel.replaceChildren();
  panel.append($("<h2>Metadata that will be minted</h2>"));
  const list = $("<dl class='meta'></dl>");
  list.append($(`<div><dt>Asset type</dt><dd></dd></div>`));
  list.querySelector("dd").textContent = selected.name;
  for (const field of selected.fields) {
    if (!values[field.id]) continue;
    const row = $(`<div><dt></dt><dd></dd></div>`);
    row.querySelector("dt").textContent = field.label;
    row.querySelector("dd").textContent = values[field.id];
    list.append(row);
  }
  const actions = $("<div class='actions'></div>");
  const back = $("<button type='button' class='btn btn-ghost'>Edit details</button>");
  const submit = $("<button type='button' class='btn btn-primary'>Create mint request</button>");
  back.addEventListener("click", renderForm);
  submit.addEventListener("click", createMint);
  actions.append(back, submit);
  const note = $("<p class='note'></p>");
  note.textContent = chain?.contractAddress
    ? `Next, your wallet will ask you to approve mint() on ${chain.chainName}.`
    : "You can generate metadata now. Deploy the contract before the wallet step.";
  panel.append(list, note, actions);
}

async function createMint() {
  const res = await fetch("/api/tokenizations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ assetType: selected.id, fields: values }),
  });
  const body = await res.json();
  if (!res.ok) {
    alert(body.error ?? "Could not create metadata.");
    return;
  }
  record = body;
  renderSign();
}

function renderSign() {
  setStep(4);
  panel.replaceChildren();
  panel.append($("<h2>Sign in your wallet</h2>"));
  const list = $("<dl class='meta'></dl>");
  const rows = [
    ["Name", record.metadata.name],
    ["Token URI", record.tokenUri],
    ["Mint page", record.mintUrl],
  ];
  for (const [label, value] of rows) {
    const row = $(`<div><dt></dt><dd class='mono'></dd></div>`);
    row.querySelector("dt").textContent = label;
    row.querySelector("dd").textContent = value;
    list.append(row);
  }
  const json = $("<pre class='json mono'></pre>");
  json.textContent = JSON.stringify(record.metadata, null, 2);
  const actions = $("<div class='actions'></div>");
  const openMint = $("<a class='btn btn-primary' href='#'>Open wallet mint</a>");
  openMint.href = record.mintUrl;
  actions.append(openMint);
  panel.append(
    $("<p class='note'>ChatGPT stops here too. Minting only happens after you approve the transaction in MetaMask or another wallet.</p>"),
    list,
    json,
    actions
  );
}

async function boot() {
  const [types, config] = await Promise.all([
    fetch("/api/asset-types").then((res) => res.json()),
    fetch("/api/config").then((res) => res.json()),
  ]);
  assetTypes = types;
  chain = config;
  document.querySelector("#network-label").textContent = config.contractAddress
    ? `${config.chainName} · ${config.contractAddress.slice(0, 6)}…${config.contractAddress.slice(-4)}`
    : `${config.chainName} · contract not deployed`;
  renderChoose();
}

boot();
