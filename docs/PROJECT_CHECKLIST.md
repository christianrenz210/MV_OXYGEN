# MV Oxygen Trading — Development Checklist

Ito ang checklist ng lahat ng feature requests / feedback para ma-track kung ano na ang
natapos at anong mga kulang pa. I-update ang status ng bawat item habang may nagagawa.

Legend:
`[x]` = TAPOS na · `[ ]` = HINDI PA / PENDING · `[~]` = PARTIAL / may kailangan pang ayusin

---

## 1. Delivery / Rider

- [x] Rider dashboard (assigned deliveries, start delivery, mark delivered)
- [x] Proof of Delivery (POD): received-by name, notes, photo; admin makikita sa rentals/refills detail
- [ ] Tanggalin ang **live tracking** (Share Location / current_lat/lng / updateLocation)
- [ ] Gawing **status lang ng order** ang ipapakita ("for delivery", parang Shopee) — hindi realtime map
- [ ] **Outstanding balance** — dapat makita ang kulang na babayaran kapag idedeliver ang produkto
- [ ] Refill deliveries: rider tatawag lang para i-collect / pickup ang refill (walk-in ang refill)

## 2. Payments / Deposit

- [ ] **Deposit payment** — lagyan ng option na **Partial** o **Full payment**
- [ ] Kapag napili ang payment type, huwag muna hihingi ng **reference number** o cash details
- [ ] **Ayusin ang Method of Payment** display/flow (cash, gcash, bank transfer, maya, atbp.)
- [ ] **Outstanding balance** makikita sa checkout/dispatch para malaman ang kulang na bayad

## 3. Walk-in Orders

- [ ] **Walk-in order** — type lang ang **pangalan** ng customer (hindi kailangan ng buong account/details)
- [ ] Walk-in ang default na flow sa **Refill** (walang approval; direct payment/walk-in)
- [ ] Alisin ang **approval** sa walk-in refill
- [ ] Walk-in payment sa refill items

## 4. Refill (suggested/feedback)

- [ ] Alisin ang **Refill sa online transaction** (admin side: DONE — removed ang refills page)
- [ ] **Bagong refill flow**: tatawag lang ang customer para magpa-refill / pickup
- [ ] Isama sa refill form: **specific sizes** at **ml/capacity** ng tank
- [ ] Isama ang **quantity** at **refill cost** (sizes + prices ng tanks)
- [ ] Itanong sa recipient: ilan rerefill + capacity, pagkatapos ilagay ang **payment amount** para ma-record ang sales
- [ ] Tanggalin ang **refill period** field → palitan ng **tank type**
- [ ] Lagyan ng **details** field (kung kinakailangan)

## 5. Inventory / Supplier

- [ ] Walang connect ang supplier sa inventory — pag **lowstock**, dapat may **action button** (hindi automatic)
- [ ] Sa pag-order, dapat may **quantity** input (hindi automatic ang lowstock)
- [ ] Ayusin ang **supplier payment logic** (may mali sa current logic ng payment ng supplier)

## 6. Reports / Dashboard

- [ ] Ayusin ang **Average** sa report dashboard — kasalukuyang nagpapakita ng **NaN**
- [ ] Dapat **system-generated** ang pag-generate ng reports (records gamit ang app data)

## 7. Content / Info

- [ ] Ayusin ang content tungkol sa **walk-in** at **online delivery** (clarify ang buong flow)

---

## Status Summary

| Area | Done | Pending |
|------|------|---------|
| Delivery / Rider | POD + dashboard | live tracking removal, order status, outstanding balance |
| Payments | — | partial/full payment, method of payment revamp |
| Walk-in | — | name-only order, walk-in flow |
| Refill | admin page removed + backed up | online refill removal, sizes/ml/cost form |
| Inventory / Supplier | — | lowstock action button, supplier payment logic |
| Reports | — | NaN average fix, system-generated reports |
| Content | — | walk-in vs online delivery info |

---

## Notes
- Backups: `backup/refill-page/` at `backup/user-refill-new-request/` (kumpleto + README-RESTORE).
- Git tag `backup/refill-before-removal` ang restoration point ng buong pre-removal state.