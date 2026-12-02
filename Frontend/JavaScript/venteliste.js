(() => {
    const apiUrl = API_BASE_URL;

    // Elementer til ventelistens tilmeldinger, tilbud og bekræftelsesdialog.
    const content = document.getElementById("waitlistContent");
    const toolbar = document.getElementById("waitlistToolbar");
    const message = document.getElementById("waitlistMessage");
    const retryButton = document.getElementById("retryWaitlist");
    const refreshButton = document.getElementById("refreshWaitlist");
    const historyCheckbox = document.getElementById("showWaitlistHistory");

    const entriesContainer = document.getElementById("waitlistEntries");
    const offersContainer = document.getElementById("waitlistOffers");
    const entriesEmpty = document.getElementById("entriesEmpty");
    const offersEmpty = document.getElementById("offersEmpty");

    const confirmDialog = document.getElementById("waitlistConfirm");
    const confirmTitle = document.getElementById("waitlistConfirmTitle");
    const confirmText = document.getElementById("waitlistConfirmText");
    const confirmButton = document.getElementById("waitlistConfirmButton");

    const entryStatuses = [
        "approved",
        "pending",
        "rejected",
        "cancelled"
    ];

    const offerStatuses = [
        "approved",
        "pending",
        "rejected"
    ];

    const statusLabels = {
        approved: "Godkendt",
        pending: "På venteliste",
        rejected: "Afvist",
        cancelled: "Annulleret",
        unknown: "Ukendt status"
    };

    let currentUser = null;
    let entries = [];
    let offers = [];
    let busy = false;

    const token = sessionStorage.getItem("mercBookingToken");

    // Viser eller skjuler ventelistens indhold og knapper.
    function setContentVisible(visible) {
        content.hidden = !visible;
        toolbar.hidden = !visible;
    }

    // Kontrollerer, at siden stadig bruger det oprindelige login.
    function sessionIsCurrent() {
        return (
            token &&
            sessionStorage.getItem("mercBookingToken") === token
        );
    }

    // Skjuler siden og sender brugeren til login.
    function redirectToLogin() {
        setContentVisible(false);

        if (sessionIsCurrent()) {
            clearLogin();
        }

        window.location.replace("login.html");
    }

    // Oversætter status fra API'ets tal eller tekst til en kendt værdi.
    function normalizeStatus(value, values) {
        if (typeof value === "number") {
            return values[value] ?? "unknown";
        }

        if (typeof value === "string") {
            const normalized = value.toLowerCase();

            if (values.includes(normalized)) {
                return normalized;
            }

            if (/^\d+$/.test(normalized)) {
                return values[Number(normalized)] ?? "unknown";
            }
        }

        return "unknown";
    }

    // Finder den normaliserede status for en ventelistetilmelding.
    function entryStatus(entry) {
        return normalizeStatus(entry.status, entryStatuses);
    }

    // Finder den normaliserede status for et ventelistetilbud.
    function offerStatus(offer) {
        return normalizeStatus(offer.status, offerStatuses);
    }

    // Sammenligner ID'er, uanset om de er modtaget som tal eller tekst.
    function sameId(first, second) {
        return first != null &&
            second != null &&
            String(first) === String(second);
    }

    // Formaterer et tidspunkt til visning på dansk.
    function formatDate(value) {
        const date = new Date(value);

        if (!Number.isFinite(date.getTime())) {
            return "Ukendt tidspunkt";
        }

        return date.toLocaleString("da-DK", {
            dateStyle: "short",
            timeStyle: "short"
        });
    }

    // Kalder venteliste-API'et og håndterer ændret login og adgangsfejl.
    // De enkelte kald dækker oprettelse, hentning og opdatering af ventelister eller tilbud.
    async function request(path, method = "GET") {
        if (!sessionIsCurrent()) {
            setContentVisible(false);
            window.location.replace("login.html");
            throw new Error("Dit login er blevet ændret.");
        }

        const response = await fetch(`${apiUrl}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!sessionIsCurrent()) {
            setContentVisible(false);
            window.location.replace("login.html");
            throw new Error("Dit login er blevet ændret.");
        }

        if (response.status === 401) {
            redirectToLogin();
            throw new Error("Dit login er udløbet.");
        }

        if (response.status === 403) {
            setContentVisible(false);
            window.location.replace("dashboard.html");
            throw new Error("Du har ikke adgang til ventelisten.");
        }

        if (!response.ok) {
            throw new Error(`Serveren svarede med HTTP ${response.status}.`);
        }

        return method === "GET" ? response.json() : null;
    }

    // Låser eller åbner handlinger, mens siden arbejder.
    function setBusy(value) {
        busy = value;

        refreshButton.disabled = value;
        retryButton.disabled = value;
        historyCheckbox.disabled = value;

        content.setAttribute("aria-busy", String(value));

        content.querySelectorAll(".waitlist-card-actions button")
            .forEach(button => {
                button.disabled = value;
            });
    }

    // Tilføjer en navngivet oplysning til et ventelistekort.
    function addDetail(list, label, value) {
        const wrapper = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");

        term.textContent = label;
        description.textContent = String(value ?? "—");

        wrapper.append(term, description);
        list.append(wrapper);
    }

    // Opretter den fælles ramme for et tilbud eller en tilmelding.
    function createCard(roomName, status, label) {
        const card = document.createElement("article");
        card.className = "waitlist-card";

        const title = document.createElement("h3");
        title.textContent = roomName || "Ukendt lokale";

        const badge = document.createElement("span");
        badge.className = "waitlist-status";
        badge.dataset.status = status;
        badge.textContent = label ?? statusLabels[status];

        const details = document.createElement("dl");
        details.className = "waitlist-details";

        card.append(title, badge, details);

        return { card, details };
    }

    // Opretter en handlingsknap, der følger sidens optaget-tilstand.
    function createButton(text, className, onClick) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = text;
        button.disabled = busy;
        button.addEventListener("click", onClick);
        return button;
    }

    // Viser en bekræftelse og returnerer brugerens valg.
    function askConfirmation(title, text, buttonText, danger = false) {
        if (confirmDialog.open) {
            return Promise.resolve(false);
        }

        const previousFocus = document.activeElement;

        confirmTitle.textContent = title;
        confirmText.textContent = text;
        confirmButton.textContent = buttonText;
        confirmButton.classList.toggle("waitlist-danger", danger);

        confirmDialog.returnValue = "";

        return new Promise(resolve => {
            confirmDialog.addEventListener("close", () => {
                if (previousFocus?.isConnected) {
                    previousFocus.focus();
                }

                resolve(confirmDialog.returnValue === "confirm");
            }, { once: true });

            confirmDialog.showModal();
            confirmDialog.scrollTop = 0;
        });
    }

    // Dette er et overblik, ikke en køplacering fra backend.
    // Tæller tidligere afventende tilmeldinger med overlappende tidsrum.
    function earlierOverlappingEntries(entry) {
        const start = new Date(entry.requestedStart).getTime();
        const end = new Date(entry.requestedEnd).getTime();
        const created = new Date(entry.createdAt).getTime();

        if (![start, end, created].every(Number.isFinite)) {
            return "Ikke tilgængeligt";
        }

        return entries.filter(other => {
            if (
                sameId(other.id, entry.id) ||
                !sameId(other.room?.id, entry.room?.id) ||
                entryStatus(other) !== "pending"
            ) {
                return false;
            }

            const otherStart = new Date(other.requestedStart).getTime();
            const otherEnd = new Date(other.requestedEnd).getTime();
            const otherCreated = new Date(other.createdAt).getTime();

            return (
                otherCreated < created &&
                otherStart < end &&
                otherEnd > start
            );
        }).length;
    }

    // Viser brugerens egne tilmeldinger og eventuelt deres historik.
    function renderEntries() {
        entriesContainer.replaceChildren();

        const ownEntries = entries
            .filter(entry => sameId(entry.user?.id, currentUser.id))
            .filter(entry =>
                historyCheckbox.checked || entryStatus(entry) === "pending"
            )
            .sort((a, b) =>
                new Date(a.requestedStart) - new Date(b.requestedStart)
            );

        entriesEmpty.hidden = ownEntries.length > 0;
        entriesEmpty.textContent = historyCheckbox.checked
            ? "Du har ingen tilmeldinger til ventelisten."
            : "Du har ingen afventende tilmeldinger til ventelisten.";

        for (const entry of ownEntries) {
            const status = entryStatus(entry);
            const { card, details } = createCard(entry.room?.name, status);

            addDetail(details, "Fra", formatDate(entry.requestedStart));
            addDetail(details, "Til", formatDate(entry.requestedEnd));
            addDetail(details, "Antal deltagere", entry.participantCount);
            addDetail(details, "Formål / kommentar", entry.comment || "—");

            if (status === "pending") {
                addDetail(
                    details,
                    "Tidligere tilmeldinger med overlappende tidsrum",
                    earlierOverlappingEntries(entry)
                );

                const actions = document.createElement("div");
                actions.className = "waitlist-card-actions";

                actions.append(createButton(
                    "Forlad ventelisten",
                    "waitlist-secondary waitlist-danger",
                    () => cancelEntry(entry)
                ));

                card.append(actions);
            }

            entriesContainer.append(card);
        }
    }

    // Viser afventende tilbud, der hører til brugerens tilmeldinger.
    function renderOffers() {
        offersContainer.replaceChildren();

        const ownEntryIds = new Set(
            entries
                .filter(entry =>
                    sameId(entry.user?.id, currentUser.id)
                )
                .map(entry => String(entry.id))
        );

        const ownOffers = offers
            .filter(offer =>
                ownEntryIds.has(String(offer.waitlistEntry?.id)) &&
                offerStatus(offer) === "pending"
            )
            .sort((a, b) =>
                new Date(a.createdAt) - new Date(b.createdAt)
            );

        offersEmpty.hidden = ownOffers.length > 0;

        for (const offer of ownOffers) {
            const booking = offer.booking;
            const { card, details } = createCard(
                booking?.room?.name,
                "pending",
                "Afventer dit svar"
            );

            addDetail(details, "Fra", formatDate(booking?.bookingStart));
            addDetail(details, "Til", formatDate(booking?.bookingEnd));
            addDetail(
                details,
                "Deltagere i din tilmelding",
                offer.waitlistEntry?.participantCount
            );

            const actions = document.createElement("div");
            actions.className = "waitlist-card-actions";

            actions.append(
                createButton(
                    "Acceptér tilbud",
                    "button",
                    () => answerOffer(offer, true)
                ),
                createButton(
                    "Afvis tilbud",
                    "waitlist-secondary waitlist-danger",
                    () => answerOffer(offer, false)
                )
            );

            card.append(actions);
            offersContainer.append(card);
        }
    }

    // Henter tilmeldinger og brugerens tilbud, før de vises.
    async function fetchLists() {
        const [newEntries, newOffers] = await Promise.all([
            request("/WaitlistEntries/getAll"),
            request("/WaitlistOffers/GetByUserId")
        ]);

        if (!sessionIsCurrent()) {
            throw new Error("Dit login er blevet ændret.");
        }

        if (!Array.isArray(newEntries) || !Array.isArray(newOffers)) {
            throw new Error("Backend returnerede et uventet format.");
        }

        entries = newEntries;
        offers = newOffers;

        renderEntries();
        renderOffers();
    }

    // Kontrollerer brugerens adgang og indlæser ventelisten.
    async function loadPage() {
        if (busy) return;

        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        setBusy(true);
        retryButton.hidden = true;
        message.textContent = "";

        let stopLoading = () => {};

        try {
            if (window.MercLoader) {
                stopLoading = window.MercLoader.start(
                    "#waitlistLoading",
                    "Henter din venteliste..."
                );
            }

            const user = await request("/users/CurrentUser");

            if (!["Teacher", "Admin"].includes(user?.role)) {
                setContentVisible(false);
                window.location.replace("dashboard.html");
                return;
            }

            if (!Number.isInteger(user.id) || user.id <= 0) {
                throw new Error("Brugerens id mangler i svaret.");
            }

            currentUser = user;

            await fetchLists();

            setContentVisible(true);
        } catch (error) {
            if (!sessionIsCurrent()) return;

            console.error("Kunne ikke hente ventelisten:", error);

            message.textContent =
                "Ventelisten kunne ikke hentes. Prøv igen.";

            retryButton.hidden = false;
        } finally {
            stopLoading();
            setBusy(false);
        }
    }

    // Sender en ventelistehandling og genindlæser den aktuelle status.
    async function performAction(path, successText) {
        if (busy) return;

        setBusy(true);
        message.textContent = "Gemmer dit svar...";

        let saved = false;

        try {
            await request(path, "PUT");
            saved = true;

            await fetchLists();

            message.textContent = successText;

            window.MercNotifications?.show(successText);
        } catch (error) {
            if (!sessionIsCurrent()) return;

            console.error("Ventelistehandlingen fejlede:", error);

            // Skjul gamle handlingsknapper, indtil listen er hentet igen.
            setContentVisible(false);
            retryButton.hidden = false;

            message.textContent = saved
                ? "Ændringen blev gemt, men listen kunne ikke opdateres. Tryk på Prøv igen."
                : "Handlingen kunne ikke bekræftes. Den kan være gemt, selv om der opstod en fejl. Tryk på Prøv igen for at hente den aktuelle status.";
        } finally {
            setBusy(false);
        }
    }

    // Bekræfter og annullerer en tilmelding til ventelisten.
    async function cancelEntry(entry) {
        if (busy) return;

        const confirmed = await askConfirmation(
            "Forlad ventelisten?",
            `Vil du forlade ventelisten til ${entry.room?.name || "lokalet"} den ${formatDate(entry.requestedStart)}?`,
            "Forlad ventelisten",
            true
        );

        if (!confirmed) return;

        await performAction(
            `/WaitlistEntries/Cancel/${entry.id}`,
            "Du har forladt ventelisten."
        );
    }

    // Bekræfter og sender brugerens svar på et tilbud.
    async function answerOffer(offer, accept) {
        if (busy) return;

        const roomName = offer.booking?.room?.name || "lokalet";
        const start = formatDate(offer.booking?.bookingStart);
        const end = formatDate(offer.booking?.bookingEnd);

        const confirmed = await askConfirmation(
            accept ? "Acceptér tilbud?" : "Afvis tilbud?",
            `Vil du ${accept ? "acceptere" : "afvise"} tilbuddet på ${roomName} fra ${start} til ${end}?`,
            accept ? "Acceptér tilbud" : "Afvis tilbud",
            !accept
        );

        if (!confirmed) return;

        const answer = accept ? "Approved" : "Rejected";

        await performAction(
            `/WaitlistOffers/AnswerOffer/${offer.id}?answer=${answer}`,
            accept
                ? "Tilbuddet er accepteret. Du kan se bookingen under Bookinger."
                : "Tilbuddet er afvist."
        );
    }

    refreshButton.addEventListener("click", loadPage);
    retryButton.addEventListener("click", loadPage);
    historyCheckbox.addEventListener("change", renderEntries);
    window.addEventListener("focus", loadPage);

    loadPage();
})();