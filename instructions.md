# Fleet platform: project requirements

This is the single file for all project requirements.

- **Part 1** holds the owner's requirements. Build these as written.
- **Part 2** holds good-to-have items, which come after everything in Part 1.

**The owner decides the phases and the order of work.** Do not propose or start a phase by yourself. When the owner names a part to build, such as "build D1 to D4", plan only that part, and say if it depends on something not built yet.

# Part 1: Requirements

## The product

- **P1.** A ready-made fleet and delivery dashboard, like a template, that many companies can use. It is for delivery companies similar to Lieferando, Flink or Swiggy that cannot afford to build their own system. We are the third-party software provider.
- **P2.** The main goal is that the system is truly useful to these companies.
- **P3.** It handles any kind of goods, both frozen and normal.
- **P4.** One app with modules for different vehicle types: e-bikes and refrigerated vans now, taxis and others such as construction vehicles later.
- **P5.** Each company sees only its own vehicles, riders and orders, never another company's.

## Companies and vehicles

- **C1.** A company is onboarded first and then adds its own vehicles.
- **C2.** The company sees each vehicle's live location, status and other details, such as battery and fridge temperature.
- **C3.** The app shows whether a vehicle is suitable for delivering certain products to a given place. For each vehicle it shows yes, risky or no, with the reason. It counts load, battery range, the fridge's own power use and product temperature.
- **C4.** There are no real vehicles yet, so realistic simulated data is used. It arrives in real time, every 1 or 5 minutes, for several vehicle types.
- **C5.** The simulation includes electric vehicles and their charging.
- **C6.** Vehicles and riders can be added with a form or by uploading a CSV file.
- **C7.** Each company has its own logo, colours and web address.
- **C8.** A company can operate in several cities and add a new city by itself, without a developer. Each vehicle, rider, compound and order belongs to one city, and rider suggestions stay within that city.

## Orders

- **O1.** A "Create order" button lets the dispatcher enter an order by hand.
- **O2.** An "Upload CSV" button adds many orders from a file. The app shows a preview and marks rows with mistakes before saving.
- **O3.** End customers follow their delivery through a private link. It shows only that delivery and stops working after it is finished.
- **O4.** Orders can also arrive automatically from the company's own online shop, without a button or a file.

## Dashboard tabs

- **T1.** There are two tabs: **Vehicles** and **Riders**.
- **T2.** The Vehicles tab has status filters, such as idle and in delivery.
- **T3.** The Riders tab has status filters, such as idle, in vehicle, and order delivered and returning to the parking area.

- **T4.** Each filter shows a live count and also changes which vehicles or riders appear on the map.
- **T5.** Both tabs have search, and extra filters for vehicle type, store, low battery and no signal.
- **T6.** Selecting a rider shows their vehicle and order. Selecting a vehicle shows its rider.

Full filter list, proposed by Claude from T2 and T3. The owner can change it:

| Vehicles | Riders |
|---|---|
| Parked in compound | Off shift |
| Idle with rider | Available, no vehicle |
| Going to pickup | In vehicle (any) |
| In delivery | Idle in vehicle |
| Returning | Going to pickup |
| Charging | In delivery |
| In repair | Delivered and returning |
| | On break |
| | Problem |

## Riders and dispatch

- **D1.** Riders have their own separate management module.
- **D2.** The dispatcher assigns a rider to a vehicle.
- **D3.** The rider and vehicle stay attached from that moment until the vehicle is parked in its parking area again.
- **D4.** When a rider has finished a delivery and is idle in the vehicle, the dispatcher can see this.
- **D5.** The dispatcher can then assign a new order to that rider, based on suggestions from the AI.
- **D6.** For each order, the AI suggests the best three riders with reasons, such as "idle for 6 min, 1.2 km away, 64% battery". The dispatcher always makes the choice.
- **D7.** Riders on their way back can receive a new order.
- **D8.** If a vehicle breaks down, its open orders can move with the rider to another vehicle.
- **D9.** The rider module includes contact details, shifts, breaks, allowed vehicle types, licence type and expiry date, delivery history, problem reports and an export of worked hours. No salary payments.
- **D10.** Riders can use a mobile app or a simple mobile web page. Both let them see their orders, update the status, scan a vehicle's QR code, confirm parking and report a problem.
- **D11.** A rider's location is recorded only during their shift.

## Attaching by QR code

- **Q1.** A rider can also attach to a vehicle by scanning its QR code.
- **Q2.** The code only identifies the vehicle. It gives no access by itself, so a stranger who scans it sees only a sign-in page, with no vehicle or company details.
- **Q3.** Attaching works only if the person is signed in as a rider of that company, is on shift, may drive that vehicle type, and is standing near the vehicle. The vehicle must be free and not in repair.
- **Q4.** The dispatcher sees every attachment at once and can undo it. Repeated failed scans raise a warning.

## Parking compound

- **K1.** Vehicles have a compound with a perimeter, and must be parked inside it.
- **K2.** A vehicle cannot be parked outside that perimeter.
- **K3.** The company draws each compound on the map. It can have several, and each vehicle has one or more it may park in.
- **K4.** The rider confirms when parked. Outside the perimeter, the app refuses and shows the way to the nearest allowed compound.
- **K5.** The dispatcher is warned when a vehicle without a rider is outside its compound or leaves it.
- **K6.** If a vehicle breaks down outside, the dispatcher can release the rider with a reason, and the vehicle is marked "in repair".

## Warnings and reports

- **W1.** The dispatcher gets warnings for late orders, low battery, no signal and warm cargo, each with a suggested next step.
- **W2.** Reports show punctuality, distance, battery use and temperature.

## Chat assistant

- **A1.** The dashboard has a chat box where the dispatcher types a question in plain language, such as "Which vans can take 200 kg of frozen fish before 5 pm?"
- **A2.** An AI model answers using only that company's live data. It cannot change anything by itself.

# Part 2: Good to have

- **G1.** Rider suggestions (D6) get better over time by learning from past deliveries, such as how long trips really took. Until then, they use fixed rules such as distance, battery and shift time left.
