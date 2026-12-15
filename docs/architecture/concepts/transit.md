---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
created_by: jared
created_on: "2026-12-09T21:12:00-05:00"
id: c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
modified_by: jared
modified_on: "2026-12-14T21:05:00-05:00"
status: completed
title: Transit
---

# Transit

## Definition

A **Transit** record represents a single travel or mobility leg on a **Trip**—such as a flight, rental car, drive, ferry, train, bus, shuttle, or airport parking span. Multi-leg journeys (e.g. `MBS Airport Parking` → `Flight MBS → FLL` → `Rental Car FLL → Caloosa Cove`) are modeled as ordered `Transit` legs on the Trip, with optional links to `from_lodging` and `to_lodging` stays.

## Fields

| Field              | Type                 | Description                                                                                |
| ------------------ | -------------------- | ------------------------------------------------------------------------------------------ |
| `id`               | string               | Unique identifier                                                                          |
| `trip`             | ref(Trip)            | Owning trip                                                                                |
| `mode`             | enum                 | `drive`, `flight`, `ferry`, `train`, `bus`, `rental_car`, `shuttle`, `parking`, or `other` |
| `title`            | string               | Short label (e.g. `Delta DL 412 (MBS → FLL)`, `Hertz Rental Car`, `MBS Long-Term Parking`) |
| `status`           | enum                 | `planned`, `booked`, `completed`, or `cancelled`                                           |
| `departure_date`   | date \| null         | Optional ISO `YYYY-MM-DD` departure/start date                                             |
| `departure_time`   | string \| null       | Optional local departure/pickup time                                                       |
| `arrival_date`     | date \| null         | Optional ISO `YYYY-MM-DD` arrival/return date                                              |
| `arrival_time`     | string \| null       | Optional local arrival/dropoff time                                                        |
| `sort_order`       | number               | Ordering index for multi-leg journeys on the same day                                      |
| `from_lodging`     | ref(Lodging) \| null | Optional origin Lodging stay                                                               |
| `to_lodging`       | ref(Lodging) \| null | Optional destination Lodging stay                                                          |
| `origin_name`      | string               | Optional origin label (e.g. `MBS`, `Home`, `Kennacraig Ferry Terminal`)                    |
| `origin_lat`       | number \| null       | Optional origin latitude                                                                   |
| `origin_lng`       | number \| null       | Optional origin longitude                                                                  |
| `destination_name` | string               | Optional destination label (e.g. `FLL`, `Islamorada`)                                      |
| `destination_lat`  | number \| null       | Optional destination latitude                                                              |
| `destination_lng`  | number \| null       | Optional destination longitude                                                             |
| `carrier`          | string               | Optional airline, ferry operator, or rental agency                                         |
| `reference_number` | string               | Optional confirmation, flight, or reservation code                                         |
| `url`              | string               | Optional booking or check-in URL                                                           |
| `estimated_cost`   | number \| null       | Optional estimated cost for quick promotion to Budget                                      |
| `currency`         | string               | ISO 4217 currency code (defaults to trip home currency)                                    |
| `notes`            | string               | Markdown notes (terminal, baggage rules, shuttle pickup, parking lot)                      |

## Behavior and Invariants

- Both `from_lodging` and `to_lodging` are optional so intermediate legs (such as `MBS → FLL` flights or airport parking) work naturally without artificially linking to a hotel.
- Planning coverage checks flag missing transit between consecutive distinct Lodgings (inter-stay warnings) as well as missing arrival (`trip.start`) and return (`trip.end`) transit (subtle hints). Any non-cancelled leg linked to the stays, falling in the transition window, or a multi-day continuous mobility span (`mode = rental_car` with `departure_date <= windowStart` and `arrival_date >= windowEnd`) satisfies the inter-stay check.
- Multi-day `rental_car` spans (`arrival_date > departure_date`) render in a dedicated **Multi-Day Mobility** chapter in the By-Home-Base Itinerary Overview (with their full pickup → drop-off date/time span) rather than being grouped solely under **Getting There**.
- Multiple **Expenses** can link to a single Transit leg (`expense.transit`), e.g. tickets + baggage fees, or rental car + tolls.
- Transit legs with resolvable origin and destination coordinates render as distinct transfer paths on the Trip Route Map.

## Examples

- `MBS Airport Parking` (`mode = parking`, `departure_date = 2027-02-26`, `arrival_date = 2027-03-06`).
- `Delta MBS → FLL` (`mode = flight`, `departure_date = 2027-02-26`, `origin_name = "MBS"`, `destination_name = "FLL"`).
- `Rental Car FLL → Caloosa Cove` (`mode = rental_car`, `departure_date = 2027-02-26`, `origin_name = "FLL"`, `to_lodging = Caloosa Cove Resort`).
