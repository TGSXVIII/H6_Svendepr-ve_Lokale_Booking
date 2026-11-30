(() => {
    const apiUrl = "http://localhost:5265/api";
    const interval = 15000;

    let running = false;
    let timer;

    // Separat mapping: de to enums har forskellige talværdier.
    const requestStatuses = {
        "0": "approved",
        "1": "pending",
        "2": "rejected",
        "3": "cancelled"
    };

    const bookingStatuses = {
        "0": "booked",
        "1": "cancelled"
    };

    function normalizeStatus(value, mapping) {
        const text = String(value).toLowerCase();
        return mapping[text] ?? text;
    }

    async function getJson(path, token, signal) {
        const response = await fetch(`${apiUrl}/${path}`, {
            headers: {
                Authorization: `Bearer ${token}`
            },
            cache: "no-store",
            signal
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return response.json();
    }

    function readSnapshot(key) {
        const saved = sessionStorage.getItem(key);

        if (!saved) return null;

        try {
            const parsed = JSON.parse(saved);

            return parsed && typeof parsed === "object" &&
                !Array.isArray(parsed)
                ? parsed
                : null;
        } catch {
            return null;
        }
    }

    function describeChange(item) {
        const date = new Date(item.start);

        const time = Number.isNaN(date.getTime())
            ? ""
            : ` (${date.toLocaleString("da-DK", {
                dateStyle: "short",
                timeStyle: "short"
            })})`;

        const description = `${item.room}${time}`;

        if (item.kind === "request") {
            switch (item.status) {
                case "approved":
                    return `Din bookinganmodning til ${description} er godkendt.`;

                case "rejected":
                    return `Din bookinganmodning til ${description} er afvist.`;

                case "cancelled":
                    return `Din bookinganmodning til ${description} er annulleret.`;
            }
        }

        if (item.kind === "booking" && item.status === "cancelled") {
            return `Din booking til ${description} er annulleret.`;
        }

        return null;
    }

    async function checkChanges() {
        if (
            running ||
            document.hidden ||
            document.querySelector("dialog[open]") ||
            !window.MercNotifications
        ) {
            return;
        }

        const token = sessionStorage.getItem("mercBookingToken");
        if (!token) return;

        running = true;

        const controller = new AbortController();
        const timeout = window.setTimeout(
            () => controller.abort(),
            10000
        );

        try {
            const user = await getJson(
                "users/CurrentUser",
                token,
                controller.signal
            );

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            // Denne overvågning er til elever.
            if (user.role !== "Student") return;

            if (!Number.isInteger(user.id) || user.id <= 0) {
                throw new Error("Brugerens id mangler i CurrentUser-svaret.");
            }

            const [requests, bookings] = await Promise.all([
                getJson(
                    "BookingRequests/getCurrentUserRequests",
                    token,
                    controller.signal
                ),
                getJson(
                    "bookings/CurrentUserBookings",
                    token,
                    controller.signal
                )
            ]);

            if (
                sessionStorage.getItem("mercBookingToken") !== token ||
                document.hidden ||
                document.querySelector("dialog[open]")
            ) {
                return;
            }

            if (!Array.isArray(requests) || !Array.isArray(bookings)) {
                throw new Error("API'et returnerede ikke de forventede lister.");
            }

            const items = [
                ...requests.map(request => ({
                    key: `request:${request.id}`,
                    kind: "request",
                    status: normalizeStatus(
                        request.status,
                        requestStatuses
                    ),
                    room: request.room?.name || "lokalet",
                    start: request.bookedFrom
                })),
                ...bookings.map(booking => ({
                    key: `booking:${booking.id}`,
                    kind: "booking",
                    status: normalizeStatus(
                        booking.status,
                        bookingStatuses
                    ),
                    room: booking.room?.name || "lokalet",
                    start: booking.bookingStart
                }))
            ];

            // Bruger-id sikrer, at forskellige brugere ikke deler historik.
            const storageKey = `mercBookingStatus:v1:${user.id}`;
            const previous = readSnapshot(storageKey);

            const current = Object.fromEntries(
                items.map(item => [item.key, item.status])
            );

            // Første indlæsning opretter udgangspunktet.
            // Gamle bookinger skal ikke udløse en masse beskeder.
            if (previous === null) {
                sessionStorage.setItem(
                    storageKey,
                    JSON.stringify(current)
                );
                return;
            }

            const changedItems = items.filter(item =>
                Object.hasOwn(previous, item.key) &&
                previous[item.key] !== item.status
            );

            const messages = changedItems
                .map(describeChange)
                .filter(Boolean);

            if (messages.length > 0) {
                // Saml ændringer, så beskeder ikke overskriver hinanden.
                MercNotifications.show(messages.join("\n\n"), {
                    type: "info",
                    duration: 0
                });
            }

            sessionStorage.setItem(
                storageKey,
                JSON.stringify(current)
            );

            if (changedItems.length > 0) {
                // Opdater også listen, hvis eleven er på Mine bookinger.
                document.dispatchEvent(new Event("bookings:changed"));
            }
        } catch (error) {
            // Behold seneste status, så en netværksfejl ikke nulstiller historikken.
            console.warn("Kunne ikke kontrollere bookingstatus:", error);
        } finally {
            window.clearTimeout(timeout);
            running = false;
        }
    }

    async function poll() {
        window.clearTimeout(timer);

        await checkChanges();

        timer = window.setTimeout(poll, interval);
    }

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            poll();
        }
    });

    poll();
})();