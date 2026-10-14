# MV Oxygen Trading — Development Checklist

Ito ang checklist ng lahat ng feature requests / feedback para ma-track kung ano na ang
natapos at anong mga kulang pa. I-update ang status ng bawat item habang may nagagawa.

Huling update: Oktubre 14, 2026 (kinumpara sa git history mula Set 5).

Legend:
`[x]` = TAPOS na · `[ ]` = HINDI PA / PENDING · `[~]` = PARTIAL / may kailangan pang ayusin

---

## 1. Delivery / Rider

- [x] Rider dashboard (assigned deliveries, start delivery, mark delivered)
- [x] Proof of Delivery (POD): received-by name, notes, photo; admin makikita sa rentals/refills detail
- [x] Tanggalin ang **live tracking** (Share Location / current_lat/lng / updateLocation) — tinanggal sa `c93514a`
- [x] Gawing **status lang ng order** ang ipapakita ("for delivery", parang Shopee) — hindi realtime map (status steps sa `/track`; rider tasks sa `9fa74e0`)
- [ ] **Outstanding balance** — dapat makita ang kulang na babayaran kapag idedeliver ang produkto (wala pa sa rider task screen)
- [ ] Refill deliveries: rider tatawag lang para i-collect / pickup ang refill (walk-in ang refill)

## 2. Payments / Deposit

- [x] **Deposit payment** — lagyan ng option na **Partial** o **Full payment** (online request at cashier checkout)
- [x] Kapag napili ang payment type, huwag muna hihingi ng **reference number** o cash details (lalabas lang pagkapili ng method)
- [x] **Ayusin ang Method of Payment** display/flow — cash at GCash na lang (GCash QR + receipt upload, `e26cd9b`, `fe7661a`)
- [x] **Outstanding balance** makikita sa checkout/dispatch para malaman ang kulang na bayad (cashier checkout + rental detail)

## 3. Walk-in Orders

- [~] **Walk-in order** — type lang ang **pangalan** ng customer (walang account na kailangan, pero hinihingi pa ang contact number)
- [ ] Walk-in ang default na flow sa **Refill** (walang approval; direct payment/walk-in)
- [ ] Alisin ang **approval** sa walk-in refill
- [ ] Walk-in payment sa refill items

## 4. Refill (suggested/feedback)

- [x] Alisin ang **Refill sa online transaction** (admin at customer side, tinanggal na lahat)
- [ ] **Bagong refill flow**: tatawag lang ang customer para magpa-refill / pickup
- [ ] Isama sa refill form: **specific sizes** at **ml/capacity** ng tank
- [ ] Isama ang **quantity** at **refill cost** (sizes + prices ng tanks)
- [ ] Itanong sa recipient: ilan rerefill + capacity, pagkatapos ilagay ang **payment amount** para ma-record ang sales
- [~] Tanggalin ang **refill period** field → palitan ng **tank type** (natanggal kasama ng lumang refill form; wala pang bagong form na may tank type)
- [ ] Lagyan ng **details** field (kung kinakailangan)

## 5. Inventory / Supplier

- [x] Walang connect ang supplier sa inventory — pag **lowstock**, dapat may **action button** (hindi automatic) — purchase request button sa low-stock alert
- [x] Sa pag-order, dapat may **quantity** input (hindi automatic ang lowstock)
- [x] Ayusin ang **supplier payment logic** — payments kahit kailan pagka-issue, may balance check (`914aebf`)

## 6. Reports / Dashboard

- [x] Ayusin ang **Average** sa report dashboard — kasalukuyang nagpapakita ng **NaN** (0 na kapag walang data)
- [x] Dapat **system-generated** ang pag-generate ng reports (records gamit ang app data) — `5fb4c27`

## 7. Content / Info

- [ ] Ayusin ang content tungkol sa **walk-in** at **online delivery** (clarify ang buong flow)

---

## Status Summary

| Area | Done | Pending |
|------|------|---------|
| Delivery / Rider | POD + dashboard, live tracking removal, order status | outstanding balance sa rider, refill pickup call |
| Payments | partial/full payment, method of payment, outstanding balance sa checkout | — |
| Walk-in | walk-in record (walang account) | name-only (walang contact), walk-in refill flow |
| Refill | online refill removed (admin + customer) + backed up | bagong refill form: sizes/ml/qty/cost/tank type |
| Inventory / Supplier | lowstock action button, quantity sa order, supplier payment logic | — |
| Reports | NaN average fix, system-generated reports | — |
| Content | — | walk-in vs online delivery info |

---

## Notes
- Backups: `backup/refill-page/` at `backup/user-refill-new-request/` (kumpleto + README-RESTORE).
- Git tag `backup/refill-before-removal` ang restoration point ng buong pre-removal state.