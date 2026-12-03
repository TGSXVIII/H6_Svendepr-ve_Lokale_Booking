(() => {
    const { redirectToLogin, formatDateTime, addDetail } = MercBooking;

    const apiUrl = `${API_BASE_URL}/bookings`;

    // Elementer til listen, dens filtre og genindlæsning ved fejl.
    const list = document.getElementById("bookingsList");
    const message = document.getElementById("bookingsMessage");
    const statusFilter = document.getElementById("bookingStatusFilter");
    const sortFilter = document.getElementById("bookingSort");
    const retryButton = document.getElementById("retryBookings");

    let bookings = [];
    let loadVersion = 0;
    let stopCurrentLoading = null;
    let ownView = "all";
    let isStudent = false;

    // Understøtter både enum-tal og tekst fra API'et.
    // Oversætter status fra API'et til en nøgle og en dansk betegnelse.
    function getStatus(value) {
        switch (String(value).toLowerCase()) {
            case "0":
            case "booked":
                return { key: "booked", label: "Godkendt" };

            case "approved":
                return { key: "booked", label: "Godkendt anmodning" };

            case "pending":
                return { key: "pending", label: "Afventer godkendelse" };

            case "1":
            case "cancelled":
                return { key: "cancelled", label: "Annulleret" };

            case "rejected":
                return { key: "rejected", label: "Afvist" };

            default:
                return { key: "unknown", label: "Ukendt status" };
        }
    }

    // Filtrerer, sorterer og opbygger kort for brugerens bookinger.
    function renderBookings() {
        list.replaceChildren();

        const visibleBookings = bookings.filter(booking => {
            if (ownView === "booking") {
                return booking.type === "booking" &&
                    getStatus(booking.status).key === "booked";
            }

            if (ownView === "request") {
                return booking.type === "request" &&
                    (
                        statusFilter.value === "all" ||
                        getStatus(booking.status).key === statusFilter.value
                    );
            }

            return statusFilter.value === "all" ||
                getStatus(booking.status).key === statusFilter.value;
        });

        const sortByCreated = sortFilter.value.startsWith("created-");
        const descending = ["created-newest", "date-latest"].includes(sortFilter.value);

        visibleBookings.sort((a, b) => {
            const first = sortByCreated ? a.createdAt : a.requestedStart;
            const second = sortByCreated ? b.createdAt : b.requestedStart;
            const firstTime = first ? new Date(first).getTime() : NaN;
            const secondTime = second ? new Date(second).getTime() : NaN;

            if (!Number.isFinite(firstTime)) return Number.isFinite(secondTime) ? 1 : 0;
            if (!Number.isFinite(secondTime)) return -1;

            return descending ? secondTime - firstTime : firstTime - secondTime;
        });

        if (visibleBookings.length === 0) {
            message.textContent =
                ownView === "request"
                    ? "Du har ingen bookinganmodninger."
                    : ownView === "booking"
                    ? "Du har ingen godkendte bookinger."
                    : "Du har ingen bookinger med den valgte status.";
            return;
        }

        message.textContent = ownView === "request"
            ? `Viser ${visibleBookings.length} bookinganmodninger.`
            : ownView === "booking"
                ? `Viser ${visibleBookings.length} godkendte bookinger.`
                : `Viser ${visibleBookings.length} af dine bookinger.`;

        for (const booking of visibleBookings) {
            const card = document.createElement("article");
            card.className = "room-card booking-card";

            const title = document.createElement("h2");
            title.textContent =
                booking.roomName || `Lokale ${booking.roomId}`;

            const status = getStatus(booking.status);
            const badge = document.createElement("span");

            badge.className =
                `booking-status booking-status-${status.key}`;
            badge.textContent = status.label;

            const details = document.createElement("dl");
            details.className = "booking-details";

            addDetail(details, "Fra", formatDateTime(booking.requestedStart));
            addDetail(details, "Til", formatDateTime(booking.requestedEnd));
            addDetail(
                details,
                "Oprettet",
                booking.createdAt
                    ? formatDateTime(booking.createdAt)
                    : "Tidspunkt ikke tilgængeligt"
            );
            addDetail(details, "Antal deltagere", String(booking.participantCount));
            addDetail(
                details,
                "Formål / kommentar",
                booking.comment?.trim() || "Ingen kommentar"
            );
            addDetail(details, "Lokaletype", booking.roomCategory);

            card.append(title, badge, details);

            // Vis annullering for kommende og igangværende bookinger.
            const canCancel =
                (booking.type === "booking" && status.key === "booked") ||
                (booking.type === "request" && status.key === "pending");

            if (
                canCancel &&
                Number.isInteger(booking.id) &&
                booking.id > 0 &&
                new Date(booking.requestedEnd).getTime() > Date.now()
            ) {
                const cancelButton = document.createElement("button");

                cancelButton.type = "button";
                cancelButton.className = "booking-cancel";
                cancelButton.textContent = booking.type === "request"
                    ? "Annuller anmodning"
                    : "Annuller booking";

                cancelButton.addEventListener("click", () => {
                    if (booking.type === "request") {
                        cancelRequest(booking, cancelButton);
                    } else {
                        cancelBooking(booking, cancelButton);
                    }
                });

                card.append(cancelButton);
            }

            list.append(card);
        }
    }

    // Henter bookinger og anmodninger; gamle svar må ikke overskrive nye.
    async function loadBookings() {
        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        const version = ++loadVersion;
        const token = sessionStorage.getItem("mercBookingToken");

        stopCurrentLoading?.();
        retryButton.hidden = true;
        statusFilter.disabled = true;
        sortFilter.disabled = true;
        list.replaceChildren();
        list.setAttribute("aria-busy", "true");
        message.textContent = "";
        const stopLoading = MercLoader.start(
            "#bookingsLoading",
            "Henter dine bookinger og anmodninger..."
        );
        stopCurrentLoading = stopLoading;

        try {
            const headers = {
                Authorization: `Bearer ${token}`
            };

            const [bookingResponse, requestResponse] = await Promise.all([
                // GET /api/bookings/CurrentUserBookings: brugerens direkte bookinger.
                fetch(`${apiUrl}/CurrentUserBookings`, { headers }),
                // GET /api/BookingRequests/getCurrentUserRequests: brugerens ventende eller behandlede anmodninger.
                fetch(
                    `${API_BASE_URL}/BookingRequests/getCurrentUserRequests`,
                    { headers }
                )
            ]);

            if (
                version !== loadVersion ||
                sessionStorage.getItem("mercBookingToken") !== token
            ) {
                return;
            }

            if (
                bookingResponse.status === 401 ||
                requestResponse.status === 401
            ) {
                redirectToLogin();
                return;
            }

            if (!bookingResponse.ok) {
                throw new Error(
                    `Bookinger kunne ikke hentes (HTTP ${bookingResponse.status}).`
                );
            }

            if (!requestResponse.ok) {
                throw new Error(
                    `Anmodninger kunne ikke hentes (HTTP ${requestResponse.status}).`
                );
            }

            const [bookingData, requestData] = await Promise.all([
                bookingResponse.json(),
                requestResponse.json()
            ]);

            if (
                version !== loadVersion ||
                sessionStorage.getItem("mercBookingToken") !== token
            ) {
                return;
            }

            if (!Array.isArray(bookingData) || !Array.isArray(requestData)) {
                throw new Error("API'et returnerede ikke de forventede lister.");
            }

            const requestStatuses = {
                "0": "approved",
                "1": "pending",
                "2": "rejected",
                "3": "cancelled"
            };

            const ownBookings = bookingData.map(booking => ({
                id: booking.id,
                type: "booking",
                roomId: booking.room?.id,
                roomName: booking.room?.name || "Ukendt lokale",
                roomCategory: booking.room?.category?.name || "Ukendt lokaletype",
                requestedStart: booking.bookingStart,
                requestedEnd: booking.bookingEnd,
                createdAt: booking.createdAt,
                comment: booking.comment,
                status: booking.status,
                participantCount: booking.participantCount
            }));

            const ownRequests = requestData.map(request => ({
                id: request.id,
                type: "request",
                roomId: request.room?.id,
                roomName: request.room?.name || "Ukendt lokale",
                roomCategory: request.room?.category?.name || "Ukendt lokaletype",
                requestedStart: request.bookedFrom,
                requestedEnd: request.bookedTo,
                createdAt: request.createdAt,
                comment: request.comment,
                status:
                    requestStatuses[String(request.status)] ??
                    String(request.status).toLowerCase(),
                participantCount: request.participantCount
            }));

            // getCurrentUserRequests returnerer kun den aktuelle brugers anmodninger.
            // Vis dem sammen med brugerens direkte bookinger i Mine bookinger.
            bookings = [...ownBookings, ...ownRequests];

            statusFilter.disabled = false;
            sortFilter.disabled = false;
            renderBookings();
            return true;
        } catch (error) {
            if (
                version !== loadVersion ||
                sessionStorage.getItem("mercBookingToken") !== token
            ) {
                return;
            }

            console.error("Kunne ikke hente reservationer:", error);

            message.textContent =
                "Dine bookinger og anmodninger kunne ikke hentes. Prøv igen.";
            retryButton.hidden = false;
        } finally {
            if (version === loadVersion) {
                list.setAttribute("aria-busy", "false");
                stopCurrentLoading = null;
            }
            stopLoading();
        }
    }

    // Beder om bekræftelse med oplysningerne for den valgte reservation.
    function confirmCancellation(reservation) {
        const isRequest = reservation.type === "request";
        const roomName =
            reservation.roomName || `Lokale ${reservation.roomId}`;

        return MercConfirm.ask({
            title: isRequest
                ? "Annuller anmodning?"
                : "Annuller booking?",

            message:
                `${roomName}\n` +
                `Fra: ${formatDateTime(reservation.requestedStart)}\n` +
                `Til: ${formatDateTime(reservation.requestedEnd)}\n\n` +
                (isRequest
                    ? "Anmodningen bliver annulleret og vil ikke længere afvente godkendelse."
                    : "Bookingen bliver annulleret, og du mister reservationen af lokalet."),

            confirmText: "Ja, annuller",

            cancelText: isRequest
                ? "Behold anmodning"
                : "Behold booking",

            danger: true
        });
    }

    // Annullerer en afventende bookinganmodning og opdaterer listen.
    async function cancelRequest(request, button) {
        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        const confirmed = await confirmCancellation(request);

        if (!confirmed) return;

        // Login kan være udløbet, mens dialogen stod åben.
        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        const token = sessionStorage.getItem("mercBookingToken");

        button.disabled = true;
        button.textContent = "Annullerer...";

        try {
            // PUT /api/BookingRequests/cancelRequest/{id}: annullerer elevens egen afventende anmodning.
            const response = await fetch(
                `${API_BASE_URL}/BookingRequests/cancelRequest/` +
                encodeURIComponent(request.id),
                {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            if (response.status === 401) {
                redirectToLogin();
                return;
            }

            if (!response.ok) {
                throw new Error(
                    `Anmodningen kunne ikke annulleres (HTTP ${response.status}).`
                );
            }

            await loadBookings();
        } catch (error) {
            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            console.error("Kunne ikke annullere anmodningen:", error);
            message.textContent =
                "Annulleringen kunne ikke bekræftes. Genindlæs listen for at kontrollere status.";
        } finally {
            button.disabled = false;
            button.textContent = "Annuller anmodning";
        }
    }

    // Annullerer en booking og henter den opdaterede liste.
    async function cancelBooking(booking, button) {
        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        if (button.disabled) return;

        const confirmed = await confirmCancellation(booking);

        if (!confirmed) return;

        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        const token = sessionStorage.getItem("mercBookingToken");

        button.disabled = true;
        button.textContent = "Annullerer...";

        try {
            // PUT /api/bookings/Cancel/{id}: annullerer elevens godkendte booking.
            const response = await fetch(
                `${apiUrl}/Cancel/${encodeURIComponent(booking.id)}`,
                {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            if (response.status === 401) {
                redirectToLogin();
                return;
            }

            if (response.status === 403) {
                throw new Error(
                    "Du har ikke adgang til at annullere denne booking."
                );
            }

            if (response.status === 404) {
                throw new Error(
                    "Bookingen blev ikke fundet. Opdater listen."
                );
            }

            if (response.status === 409) {
                throw new Error(
                    "Bookingen kan ikke længere annulleres. Opdater listen."
                );
            }

            if (!response.ok) {
                throw new Error(
                    `Annulleringen kunne ikke bekræftes ` +
                    `(HTTP ${response.status}). Opdater listen før et nyt forsøg.`
                );
            }

            const refreshed = await loadBookings();

            if (sessionStorage.getItem("mercBookingToken") !== token) return;

            if (refreshed) {
                message.textContent = "Din booking er annulleret.";
            } else if (!retryButton.hidden) {
                message.textContent =
                    "Din booking er annulleret, men listen kunne ikke opdateres. Prøv igen.";
            }
        } catch (error) {
            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            console.error("Kunne ikke annullere booking:", error);

            message.textContent = error instanceof TypeError
                ? "Forbindelsen blev afbrudt. Opdater listen for at kontrollere status."
                : error.message;
        } finally {
            button.disabled = false;
            button.textContent = "Annuller booking";
        }
    }

    statusFilter.addEventListener("change", renderBookings);
    sortFilter.addEventListener("change", renderBookings);
    retryButton.addEventListener("click", loadBookings);

    // Når bookingAnmodninger.js eller bookingNotifications.js ændrer status,
    // genindlæses Mine bookinger automatisk uden fuld sidegenindlæsning.
    document.addEventListener("bookings:changed", loadBookings);

    // booking.js bruger denne lille listekontrol til elevfanerne.
    window.MercMyBookings = Object.freeze({
        showAll() {
            isStudent = false;
            ownView = "all";
            statusFilter.value = "all";
            renderBookings();
        },
        showApproved() {
            isStudent = true;
            ownView = "booking";
            statusFilter.value = "all";
            renderBookings();
        },
        showRequests() {
            isStudent = true;
            ownView = "request";
            statusFilter.value = "all";
            renderBookings();
        }
    });

    loadBookings();
})();