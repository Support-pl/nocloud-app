# Golden data of the OLD VDS calculator

Captured from base commit `a0fa91b8` (`origin/dev`) by `tests/calculator/capture/capture.mjs`: a dev server of the old code
with a temporary (never committed) `window.__calc` / `window.__page` read-only hook, every API call answered by
`page.route` from `../api/*.json`. Each `<scenario>.json` holds `selection` (the old state mapped to the new selection shape;
units: ram GB, disk MB), `prices` (periodic / installation / total / totalWithPromo as displayed), `requests`
(exact bodies of `services` create/update, `instances.create`, `sp.invoke`) and `redirect`.

Regenerate: start the old code with the hook and run `node tests/calculator/capture/capture.mjs [scenario...]`
(needs the global `playwright-core`). The files are the reference for `tests/calculator/golden.test.mjs`.
Every `pageerror: [unimplemented] ...GetInvoices` in `consoleErrors` comes from the mock (the invoices endpoint is not mocked).

## Scenarios
- `guest-saved-order`: guest (not logged in) builds an ione order: the link / localStorage.data format
- `ione-dynamic-hcpu`: ione DYNAMIC hourly with the highCPU switch on (plan-level highCPU), Medium
- `ione-dynamic-hourly`: ione DYNAMIC hourly (linkedPlan products), Small, pay-as-you-go
- `ione-static-addons-tags`: ione STATIC, Standard monthly; Daily backup then Weekly backup (same meta.tag => exclusive) + Monitoring
- `ione-static-annual-fee`: ione STATIC, Pro, annually (installation fee 15), existing service (PATCH /services)
  - **OLD BUG** (new code must differ, tests assert the fixed behaviour): installation fee is scaled together with the periodic price for Annually (price += fee before the period switch)
- `ione-static-monthly`: ione STATIC, Standard, monthly, no addons, no service yet (PUT /services)
- `ione-static-nonnumeric-os`: ione STATIC, CentOS first then a template with a non-numeric id (old code keeps the previous numeric id)
  - **OLD BUG** (new code must differ, tests assert the fixed behaviour): template_id of the previously chosen numeric template is sent for a template with a non-numeric id
- `ione-static-product-addon`: ione STATIC, Pro monthly with the product-level addon Extra IPv4
- `ione-static-promocode`: ione STATIC, Standard monthly with promocode SAVE20 (-20% on plan prices)
- `ione-vpn-annual`: ione-vpn annually
- `ione-vpn-monthly`: ione-vpn: only the location step, os/name/password are filled by the page
- `keyweb-annual-period-change`: keyweb KVM 3: os/name chosen on monthly, then the period is switched to yearly (old code wipes the hostname)
  - **OLD BUG** (new code must differ, tests assert the fixed behaviour): config.hostname is lost when the period (or tariff) changes after the name was typed
- `keyweb-monthly-backup`: keyweb KVM 2 monthly, Debian, weekly backup
- `ovh-cloud-hourly-ssh`: ovh cloud B3-16 hourly with an ssh key (config.ssh); pay-as-you-go
- `ovh-cloud-monthly`: ovh cloud B3-32 monthly
- `ovh-cloud-single-plan-location`: ovh cloud: a location with exactly one plan (WAW1) - the old default selection throws
  - **OLD BUG** (new code must differ, tests assert the fixed behaviour): sortedProducts.value[1].title throws when the location has a single plan; the plan is never selected
- `ovh-dedicated-annual`: ovh dedicated KS-B yearly with the default ram/disk
- `ovh-dedicated-monthly`: ovh dedicated KS-A monthly: ram 64 GB, raid 2x960 SSD, public network 1 Gbps, installation fee
- `ovh-vps-annual-windows`: ovh vps VPS-1 yearly with Windows Server 2022 (priced) and the extra disk addon
  - **OLD BUG** (new code must differ, tests assert the fixed behaviour): the availability re-check right before the order re-runs the default OS pick and silently replaces the chosen Windows by the cheapest OS: the order is created with Debian while the summary showed (and charged) Windows
- `ovh-vps-availability-error`: ovh vps: get_vps_availability fails (500) => everything stays orderable
- `ovh-vps-default-falls-back`: ovh vps: the default tariff VPS-2 is out of stock => the first orderable tariff is picked
- `ovh-vps-monthly-linux`: ovh vps, default tariff (second one), monthly, default OS (cheapest available), optional backup
- `ovh-vps-out-of-stock`: ovh vps VPS-3 is out of stock in GRA: the order button is disabled
- `ovh-vps-windows-out-of-stock`: ovh vps VPS-2 (default): linux in stock, windows out of stock => windows images are greyed, default os is linux
- `proxmox-hcpu`: proxmox (aliased to ione in the UI), Basic with the product-level highCPU variant, monthly
- `proxmox-plain`: proxmox, Pro without highCPU, monthly
- `restore-local-storage`: logged in user returns with localStorage.data from the guest order
- `restore-query-data`: the copied link (?data=...) is opened by a guest
- `restore-query-product`: ovh dedicated opened with ?product=KS-B (the configuration view of that product)

## Where the old output is a bug (S2 lists these in the PR)
Marked **OLD BUG** above, plus bugs that are visible only in code, not in a captured scenario:
- `cloud.js createOrder`: `localStorage.data` removed before the order succeeds; extra instance/namespace lookup after create.
- `cloud.js`: panel errors reset 100 ms after a tariff change; `options.js`: saved order restored after 1 s over the client's choice.
- `button.vue`/`createActions.vue`: weak password does not block OK; `createOrder()` rejection not caught (endless loading).
- `createPaas.vue`: `router.beforeEach` added on every visit.
- `plans.js`: addons are not loaded when `planId` changes together with a different period.

## Notes for reading the data
- `preview` / `previewPeriods` is the state right after the page loaded and depends on request timing in the old page (a second capture gave
  other numbers), so no test relies on it; the "from" price rule is covered by a unit test instead.
- `restore-*` scenarios record the selection the old page restored; the old price shown after `?product=` restore was stale (49 for a
  tariff that costs 89), so only the restored selection is compared.

## Intended differences of the new layer (S2 repeats them in the PR)
Payload and prices are identical to the old calculator for the same selection, except:
1. `ione-static-annual-fee`: the installation fee is no longer multiplied by the yearly period (old total 856.3, new 688.8).
2. `ione-static-nonnumeric-os`: no `template_id` for a non numeric template id (the old page re-sent the previous numeric one).
3. `keyweb-annual-period-change`: `config.hostname` is kept when the size / period changes.
4. `ovh-vps-annual-windows`: the chosen OS (Windows) is ordered; the old re-check silently replaced it by the cheapest OS.
5. `ovh-cloud-single-plan-location`: the only tariff of a location is selected (the old page threw).
6. ovh dedicated: ram / disk are kept when only the period changes (the old page reset them to the first option).
7. Saved orders (`localStorage.data` / `?data=`) of keyweb no longer contain `username` / `password` in `ovhConfig`.
8. ovh addon uuids belong to one duration: after a period change the same addon (same `meta.key`) of the new duration is selected.
