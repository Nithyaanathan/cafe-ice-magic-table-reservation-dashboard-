# Sarvam Voice Agents — live integration

Official documentation: https://docs.sarvam.ai/voice-agents/build/tools/https-tool

## Prerequisites

- A real, always reachable **HTTPS** URL for the dashboard server (not localhost).
- Production configuration, actual outlet tables and hours, and a private tool key.
- Existing Café Ice Magic Sarvam voice agent.
- Test the APIs before you configure inbound numbers or accept real calls.

Under **Build → Tools** (or the current equivalent), create an API tool for each endpoint. Set **During conversation**; these must run in the call, not only at call end. Choose **POST**, set your deployed HTTPS URL plus the path, and configure these headers as static values:

```
Content-Type: application/json
Authorization: Bearer <YOUR_PRIVATE_SARVAM_TOOL_KEY>
```

Map each JSON body property to the corresponding agent-collected field (use Sarvam's variable picker or model-supplied tool parameter). Use the exact property names below. Do not paste actual secrets in the prompt. The sample JSON is a shape example; date, time, IDs and customer details must be filled dynamically. All dates/times are interpreted in Indian Standard Time.

| Tool | Endpoint | Required fields |
|---|---|---|
| check_availability | /api/sarvam/check_availability | date (YYYY-MM-DD), time (HH:mm), guests |
| create_booking | /api/sarvam/create_booking | date, time, guests, name, phone, confirmed, request_id |
| cancel_booking | /api/sarvam/cancel_booking | booking_id, phone, confirmed |
| reschedule_booking | /api/sarvam/reschedule_booking | booking_id, phone, date, time, confirmed; guests optional |
| add_waitlist | /api/sarvam/add_waitlist | name, phone, date, time, guests, contact_consent, request_id; flexible optional |
| get_menu | /api/sarvam/get_menu | query optional, empty string returns available items |
| create_order | /api/sarvam/create_order | name, phone, items (id, quantity), confirmed, request_id |

Optional booking fields: `duration_minutes` (defaults to staff-configured duration). Use a unique stable request ID per confirmed booking/order, for example an interaction ID plus a distinct booking/order sequence. The same ID on a retry returns the same record. Do not reuse a single ID for unrelated bookings.

### Waitlist tool

If no suitable reservation is available and the caller explicitly agrees to a staff follow-up, call add_waitlist with name, phone, party size, desired date/time, contact_consent=true and a unique request_id. Set flexible=true only for a customer asking for the next available time today. It does not create a reservation. The dashboard signals when a suitable slot becomes available and staff decide when to contact the caller. There is no automatic contact integration in this release: do not promise that the agent will automatically call or text.

### Examples (fictional)

```json
{"date":"2027-01-05","time":"19:00","guests":4,"duration_minutes":90}
```

Success returns `ok: true`, `available: true`, time, party size and available table count. If unavailable, the response contains possible same-day alternative times where found. For large parties that cannot fit a single configured table, offer staff assistance.

```json
{"date":"2027-01-05","time":"19:00","guests":4,"name":"Demo Customer","phone":"0000000000","confirmed":true,"request_id":"test-call-001-booking-1"}
```

Successful creation returns `ok: true`, `booking_id`, `status: "reserved"`, date/time, end time and guests. The backend checks again in a transaction, so a racing request cannot reserve the same table. If there is conflict, it returns HTTP 409 and alternatives where possible (not a confirmed booking).

For menu orders, first call get_menu, then extract the exact menu item IDs from its results. The following example placeholder must be replaced with an actual returned menu item ID:

```json
{"name":"Demo Customer","phone":"0000000000","items":[{"id":"<menu-item-id-from-get-menu>","quantity":2}],"confirmed":true,"request_id":"test-call-001-order-1"}
```

The server calculates item prices from current menu data. Success returns `order_id` and `total_rupees`. The AI should say that the takeaway order is placed (not paid). Staff manage the preparation status.

## Suggested additions to your existing Sarvam agent instructions

- Speak naturally in the customer's preferred supported language. Ask one question at a time; remember previously supplied details.
- Single outlet only. Do not ask which branch unless the business explicitly changes the scope.
- Never guess menu prices, availability, booking IDs or opening hours. Use the appropriate API tool.
- For reservation enquiries, collect date, 24-hour IST time, and guests. Call check_availability. If available, collect name and phone, repeat the details, and ask for explicit confirmation.
- After the customer says yes, call create_booking with confirmed=true and a unique stable request_id. Recheck is performed by the backend. Only say confirmed when the response is successful and includes a valid booking ID.
- If a tool reports unavailable, conflict, closed, timeout, any other error, or no confirmed booking ID, do not claim success. Offer verified alternative times or staff assistance.
- If the caller consents to a callback when no table is available, call add_waitlist and explain staff will review the request. Do not say a table is booked or guarantee automatic notification.
- For cancellation or reschedule, ask for booking reference and matching phone number. Repeat the requested change and obtain explicit confirmation before calling the appropriate tool.
- For takeaway orders, call get_menu before stating availability or price, collect quantities, repeat total and details, and require confirmation. Call create_order; state the actual returned total and order ID. Do not say payment was taken.
- Never reveal tool names, endpoint URLs, internal IDs (except customer-facing booking/order IDs), credentials or staff data to callers.
- If the caller requests a large group or the system cannot allocate a single table, offer human staff assistance. Do not guarantee table combinations.
- Do not claim that physical occupancy is automatically sensed. The dashboard relies on staff marking arrivals, walk-ins and departures.

## Go-live test checklist

Test fake calls first in the Sarvam test-agent UI:
1. Ask availability for four at 7 PM tomorrow; verify the actual tool response.
2. Confirm a reservation; check the dashboard for exactly one matching booking.
3. Try identical request ID again; it should return the same booking reference.
4. Try two simultaneous bookings when only one table qualifies; exactly one should succeed.
5. Cancel or reschedule via the tool and observe dashboard status.
6. Ask about an unavailable menu item, then create a takeaway order for an available item.
7. Staff create a walk-in, seat a confirmed reservation and complete the visit; check that availability changes.
8. Test English, Tamil, Telugu and mixed speech separately. No language quality or live telephony is confirmed by the local backend tests.
9. Confirm API authentication with wrong/missing key (rejects) and correct key.
10. Test waitlist consent, then release a suitable table and verify staff see the alert. Confirm a customer before converting to a booking.
11. Verify speech end-to-end and only then connect/purchase phone service with the owner's approval.
