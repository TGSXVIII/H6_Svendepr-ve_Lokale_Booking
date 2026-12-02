(() => {
    const apiUrl = API_BASE_URL;
    const token = sessionStorage.getItem("mercBookingToken");

    // Søgeresultater og tilstand for lokaler, ledighed og venteliste.
    let rooms = [];
    let currentUser = null;
    let currentSearch = null;
    let availableRoomIds = new Set();
    let waitlistEntries = [];
    let waitlistLoaded = false;
    let roomsLoaded = false;
    let selectedAction = null;
    let submitting = false;
    let searchVersion = 0;

    // Formularfelter og visning til søgning efter et lokale.
    const searchForm = document.getElementById("roomSearchForm");
    const dateInput = document.getElementById("bookingDate");
    const startInput = document.getElementById("startTime");
    const endInput = document.getElementById("endTime");
    const participantsInput = document.getElementById("participants");
    const floorInput = document.getElementById("floor");
    const categoryInput = document.getElementById("roomCategory");
    const selectedRoomFilter = document.getElementById("selectedRoomFilter");
    const requestedRoomId =
        new URLSearchParams(window.location.search).get("roomId");
    document.getElementById("selectedRoomField").hidden = !requestedRoomId;
    const searchButton = searchForm.querySelector('button[type="submit"]');
    const roomsGrid = document.getElementById("roomsGrid");
    const searchMessage = document.getElementById("searchMessage");

    // Elementer til dialogen for booking eller ventelistetilmelding.
    const bookingDialog = document.getElementById("bookingDialog");
    const bookingForm = document.getElementById("bookingForm");
    const bookingTitle = document.getElementById("bookingTitle");
    const bookingSummary = document.getElementById("bookingSummary");
    const bookingPurpose = document.getElementById("bookingPurpose");
    const bookingPurposeCounter =
        document.getElementById("bookingPurposeCounter");
    const bookingMessage = document.getElementById("bookingMessage");
    const closeBooking = document.getElementById("closeBooking");
    const submitButton =
        bookingForm.querySelector('button[type="submit"]');

    const equipmentFieldset =
        searchForm.querySelector(".equipment-filter");

    let equipmentLoaded = false;
    const equipmentByRoom = new Map();

    if (equipmentFieldset) {
        equipmentFieldset.disabled = true;
    }

    // Henter udstyrstyper og hvert lokales udstyr til kort og filtre.
    async function loadEquipment() {
        equipmentLoaded = false;
        equipmentByRoom.clear();

        if (equipmentFieldset) {
            equipmentFieldset.disabled = true;
            equipmentFieldset.replaceChildren();

            addText(equipmentFieldset, "legend", "Udstyr");
            addText(equipmentFieldset, "p", "Henter udstyr...");
        }

        try {
            const [types, roomResults] = await Promise.all([
                apiRequest("/Equipment/getAll"),
                Promise.allSettled(
                    rooms.map(room =>
                        apiRequest(
                            `/Equipment/getByRoomId/${encodeURIComponent(room.id)}`
                        )
                    )
                )
            ]);

            if (!sessionIsCurrent()) return;

            if (
                !Array.isArray(types) ||
                types.some(type =>
                    !Number.isInteger(type.id) ||
                    typeof type.name !== "string"
                )
            ) {
                throw new Error("Udstyrstyperne har et uventet format.");
            }

            let allRoomsLoaded = true;

            roomResults.forEach((result, index) => {
                if (
                    result.status !== "fulfilled" ||
                    !Array.isArray(result.value) ||
                    result.value.some(item =>
                        !Number.isInteger(item.equipment?.id) ||
                        typeof item.equipment?.name !== "string" ||
                        !Number.isInteger(item.quantity) ||
                        item.quantity < 0
                    )
                ) {
                    allRoomsLoaded = false;
                    return;
                }

                equipmentByRoom.set(
                    String(rooms[index].id),
                    result.value.filter(item => item.quantity > 0)
                );
            });

            if (!allRoomsLoaded) {
                throw new Error("Udstyr kunne ikke hentes for alle lokaler.");
            }

            equipmentLoaded = true;

            if (!equipmentFieldset) return;

            equipmentFieldset.replaceChildren();
            addText(equipmentFieldset, "legend", "Udstyr");
            const help = addText(
                equipmentFieldset,
                "p",
                "Vælg udstyr, og angiv det mindste antal, lokalet skal have.",
                "equipment-filter-help"
            );

            help.id = "equipmentFilterHelp";

            const sortedTypes = [...types].sort((a, b) =>
                a.name.localeCompare(b.name, "da", {
                    numeric: true,
                    sensitivity: "base"
                })
            );

            if (!sortedTypes.length) {
                addText(
                    equipmentFieldset,
                    "p",
                    "Der er endnu ikke oprettet udstyrstyper."
                );
                return;
            }

            for (const type of sortedTypes) {
                const row = document.createElement("div");
                row.className = "equipment-filter-item";

                const label = document.createElement("label");

                const checkbox = document.createElement("input");
                checkbox.type = "checkbox";
                checkbox.name = "equipment";
                checkbox.value = String(type.id);
                checkbox.dataset.equipmentFilter = "";

                label.append(
                    checkbox,
                    document.createTextNode(` ${type.name}`)
                );

                const quantityField = document.createElement("div");
                quantityField.className = "equipment-filter-quantity";

                const quantityInput = document.createElement("input");
                quantityInput.id = `equipmentMinimum-${type.id}`;
                quantityInput.setAttribute("aria-describedby", "equipmentFilterHelp");
                quantityInput.type = "number";
                quantityInput.min = "1";
                quantityInput.max = "2147483647";
                quantityInput.step = "1";
                quantityInput.value = "1";
                quantityInput.required = true;
                quantityInput.disabled = true;
                quantityInput.dataset.equipmentQuantity = "";
                quantityInput.setAttribute(
                    "aria-label",
                    `Mindst antal ${type.name}`
                );

                // Kører før formularens eksisterende input-handler,
                // så søgningen nulstilles med den nye tilstand.
                checkbox.addEventListener("input", () => {
                    quantityInput.disabled = !checkbox.checked;
                });

                quantityField.append(quantityInput);                
                row.append(label, quantityField);
                equipmentFieldset.append(row);
            }

            equipmentFieldset.disabled = false;
        } catch (error) {
            console.error("Kunne ikke hente udstyr:", error);

            if (!sessionIsCurrent()) return;

            if (equipmentFieldset) {
                equipmentFieldset.replaceChildren();
                addText(equipmentFieldset, "legend", "Udstyr");
                addText(
                    equipmentFieldset,
                    "p",
                    "Udstyrsfilteret kunne ikke indlæses. Genindlæs siden for at prøve igen."
                );
                equipmentFieldset.disabled = true;
            }
        }
    }

    // Samler de valgte udstyrstyper og deres minimumsantal.
    function selectedEquipmentRequirements() {
        if (!equipmentLoaded || !equipmentFieldset) {
            return [];
        }

        return [...equipmentFieldset.querySelectorAll(
            ".equipment-filter-item"
        )]
            .filter(row =>
                row.querySelector("[data-equipment-filter]").checked
            )
            .map(row => ({
                id: row.querySelector("[data-equipment-filter]").value,
                quantity: Number(
                    row.querySelector("[data-equipment-quantity]").value
                )
            }));
    }

    // Kontrollerer, at siden stadig tilhører det oprindelige login.
    function sessionIsCurrent() {
        return (
            token &&
            sessionStorage.getItem("mercBookingToken") === token
        );
    }

    // Kræver et aktivt login, før oplysninger hentes eller ændres.
    function requireLogin() {
        if (sessionIsCurrent() && hasActiveLogin()) {
            return true;
        }

        window.location.replace("login.html");
        return false;
    }

    // Afgør, om brugerens rolle kan tilmelde sig ventelisten.
    function canUseWaitlist() {
        return ["Teacher", "Admin"].includes(currentUser?.role);
    }

    // Henter data eller sender handlinger med brugerens login-token.
    // Selve metoden og endpointet afgør, om en handling er GET eller POST.
    async function apiRequest(path, body) {
        if (!requireLogin()) {
            throw new Error("Log ind igen.");
        }

        const response = await fetch(`${apiUrl}${path}`, {
            method: body === undefined ? "GET" : "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body === undefined
                    ? {}
                    : { "Content-Type": "application/json" })
            },
            ...(body === undefined
                ? {}
                : { body: JSON.stringify(body) })
        });

        if (!sessionIsCurrent()) {
            window.location.replace("login.html");
            throw new Error("Dit login er blevet ændret.");
        }

        if (response.status === 401) {
            clearLogin();
            window.location.replace("login.html");
            throw new Error("Dit login er udløbet.");
        }

        if (!response.ok) {
            const error = new Error(
                response.status === 403
                    ? "Du har ikke adgang til denne handling."
                    : response.status === 409
                        ? "Der opstod en konflikt. Luk dialogen, og søg igen."
                        : `Serveren svarede med HTTP ${response.status}.`
            );

            error.status = response.status;
            throw error;
        }

        return body === undefined ? response.json() : null;
    }

    // Kontrollerer de brugeroplysninger, der bruges til rollebaserede handlinger.
    function validateUser(user) {
        if (
            !user ||
            !Number.isInteger(user.id) ||
            !["Student", "Teacher", "Admin"].includes(user.role)
        ) {
            throw new Error("Backend returnerede uventede brugeroplysninger.");
        }

        return user;
    }

    // Returnerer dagens dato i browserens lokale tidszone til datofeltet.
    function getLocalDate() {
        const now = new Date();

        return [
            now.getFullYear(),
            String(now.getMonth() + 1).padStart(2, "0"),
            String(now.getDate()).padStart(2, "0")
        ].join("-");
    }

    // Omdanner minutter efter midnat til et klokkeslæt.
    function formatTime(minutes) {
        return (
            String(Math.floor(minutes / 60)).padStart(2, "0") +
            ":" +
            String(minutes % 60).padStart(2, "0")
        );
    }

    // Tilpasser sluttiderne til den valgte starttid.
    function updateEndTimeOptions() {
        const previousValue = endInput.value;

        endInput.replaceChildren();
        endInput.setCustomValidity("");

        if (!startInput.value) {
            endInput.add(new Option("Vælg starttidspunkt først", ""));
            endInput.disabled = true;
            return;
        }

        const [hours, minutes] = startInput.value.split(":").map(Number);

        endInput.disabled = false;
        endInput.add(new Option("Vælg sluttidspunkt", ""));

        for (let time = hours * 60 + minutes + 5; time <= 17 * 60; time += 5) {
            const value = formatTime(time);
            endInput.add(new Option(value, value));
        }

        if ([...endInput.options].some(option => option.value === previousValue)) {
            endInput.value = previousValue;
        }
    }

    // Kontrollerer, at bookingens tidsrum er gyldigt og starter i fremtiden.
    function validateTimes() {
        dateInput.min = getLocalDate();
        startInput.setCustomValidity("");
        endInput.setCustomValidity("");

        if (
            startInput.value &&
            endInput.value &&
            endInput.value <= startInput.value
        ) {
            endInput.setCustomValidity(
                "Sluttidspunktet skal være efter starttidspunktet."
            );
        }

        if (
            dateInput.value &&
            startInput.value &&
            new Date(`${dateInput.value}T${startInput.value}`) <= new Date()
        ) {
            startInput.setCustomValidity(
                "Starttidspunktet skal være i fremtiden."
            );
        }
    }

    // Danner en læsbar titel ud fra lokalets nummer og navn.
    function getRoomTitle(room) {
        if (room.number && room.name && room.number !== room.name) {
            return `${room.number} – ${room.name}`;
        }

        return room.number || room.name || `Lokale ${room.id}`;
    }

    // Samler kendte betegnelser for samme etage under én værdi.
    function normalizeFloor(value) {
        const floor = String(value ?? "").trim().toLowerCase();

        const aliases = {
            "ground floor": "0",
            "stue": "0",
            "stueetage": "0",
            "stueetagen": "0",
            "first floor": "1",
            "second floor": "2",
            "third floor": "3",
            "fourth floor": "4",
            "fifth floor": "5"
        };

        if (Object.hasOwn(aliases, floor)) {
            return aliases[floor];
        }

        const match = floor.match(/^(\d+)(?:\.?\s*etage)?$/);

        return match ? String(Number(match[1])) : String(value ?? "").trim();
    }

    // Omdanner en etageværdi til den tekst, brugeren ser.
    function getFloorLabel(value) {
        const floor = normalizeFloor(value);

        if (floor === "0") {
            return "Stueetagen";
        }

        return /^\d+$/.test(floor)
            ? `${floor}. Etage`
            : floor || "Etage ikke angivet";
    }

    // Opretter et tekstelement og indsætter det i den valgte beholder.
    function addText(parent, tag, text, className = "") {
        const element = document.createElement(tag);
        element.textContent = text;
        element.className = className;
        parent.append(element);
        return element;
    }

    // Udfylder etage- og lokaletypefiltre ud fra de indlæste lokaler.
    function populateFilters() {
        floorInput.replaceChildren(new Option("Alle etager", ""));
        categoryInput.replaceChildren(new Option("Alle lokaletyper", ""));

        const floors = [...new Set(
            rooms.map(room => room.floor).filter(Boolean)
        )].sort((a, b) => a.localeCompare(b, "da", { numeric: true }));

        floors.forEach(floor => {
            floorInput.add(new Option(getFloorLabel(floor), floor));
        });

        const categories = new Map();

        for (const room of rooms) {
            if (room.categoryId !== null) {
                categories.set(String(room.categoryId), room.categoryName);
            }
        }

        [...categories.entries()]
            .sort((a, b) => a[1].localeCompare(b[1], "da"))
            .forEach(([id, name]) => {
                categoryInput.add(new Option(name, id));
            });

        floorInput.disabled = floors.length === 0;
        categoryInput.disabled = categories.size === 0;
    }

    // Afgør, om en ventelistetilmelding stadig afventer.
    function pendingEntry(entry) {
        return (
            entry.status === 1 ||
            String(entry.status).toLowerCase() === "pending" ||
            entry.status === "1"
        );
    }

    // Finder aktive tilmeldinger til lokalet med overlappende tidsrum.
    function entriesForRoom(room, search = currentSearch) {
        if (!search || !waitlistLoaded) return [];

        return waitlistEntries.filter(entry =>
            String(entry.room?.id) === String(room.id) &&
            pendingEntry(entry) &&
            new Date(entry.requestedStart).getTime() < search.endTime &&
            new Date(entry.requestedEnd).getTime() > search.startTime
        );
    }

    // Kontrollerer, om brugeren allerede venter på lokalet i tidsrummet.
    function alreadyWaiting(room) {
        return entriesForRoom(room).some(entry =>
            String(entry.user?.id) === String(currentUser.id)
        );
    }

    // Finder de lokaler, der opfylder den aktuelle søgnings filtre.
    function matchingRooms() {
        const roomId = currentSearch
            ? currentSearch.roomId
            : selectedRoomFilter.value;

        const selectedRooms = roomId
            ? rooms.filter(room => String(room.id) === roomId)
            : rooms;

        if (!currentSearch) return selectedRooms;

        return selectedRooms.filter(room => {
            const matchesCapacity =
                room.capacity >= currentSearch.participants;

            const matchesFloor =
                !currentSearch.floor ||
                room.floor === currentSearch.floor;

            const matchesCategory =
                !currentSearch.categoryId ||
                String(room.categoryId) === currentSearch.categoryId;

            const roomEquipment =
                equipmentByRoom.get(String(room.id)) ?? [];

            const matchesEquipment =
                currentSearch.equipmentRequirements.every(requirement =>
                    roomEquipment.some(item =>
                        String(item.equipment.id) === requirement.id &&
                        item.quantity >= requirement.quantity
                    )
                );

            return (
                matchesCapacity &&
                matchesFloor &&
                matchesCategory &&
                matchesEquipment
            );
        });
    }

    // Viser lokalekort med udstyr, ledighed og mulige handlinger.
    function renderRooms() {
        roomsGrid.replaceChildren();

        const sortedRooms = [...matchingRooms()].sort((a, b) => {
            if (currentSearch && a.capacity !== b.capacity) {
                return a.capacity - b.capacity;
            }

            return getRoomTitle(a).localeCompare(getRoomTitle(b), "da", {
                numeric: true,
                sensitivity: "base"
            });
        });

        for (const room of sortedRooms) {
            const card = document.createElement("article");
            card.className = "room-card";

            addText(card, "h2", getRoomTitle(room));
            addText(
                card,
                "p",
                `${room.categoryName} · ${getFloorLabel(room.floor)}`
            );
            addText(card, "p", `${room.capacity} personer`);

            const roomEquipment = equipmentByRoom.get(String(room.id));

            const equipmentText = roomEquipment === undefined
                ? "Udstyrsoplysninger kunne ikke hentes."
                : roomEquipment.length === 0
                    ? "Intet udstyr registreret."
                    : [...roomEquipment]
                        .sort((a, b) =>
                            a.equipment.name.localeCompare(b.equipment.name, "da")
                        )
                        .map(item => `${item.equipment.name}: ${item.quantity}`)
                        .join(" · ");

            addText(card, "p", equipmentText, "room-status");

            const available =
                currentSearch && availableRoomIds.has(String(room.id));

            addText(
                card,
                "p",
                !currentSearch
                    ? "Vælg et tidsrum for at kontrollere ledighed."
                    : available
                        ? "Ledigt i det valgte tidsrum."
                        : "Optaget i det valgte tidsrum.",
                "room-status"
            );

            if (currentSearch && canUseWaitlist()) {
                addText(
                    card,
                    "p",
                    waitlistLoaded
                        ? `${entriesForRoom(room).length} på venteliste med overlappende tidsrum.`
                        : "Ventelisten kunne ikke hentes. Søg igen.",
                    "room-status"
                );
            }

            let text = "Vælg tidsrum først";
            let disabled = !currentSearch;
            let mode = "booking";

            if (currentSearch && available) {
                text = "Vælg lokale";
            } else if (currentSearch) {
                mode = "waitlist";

                if (!canUseWaitlist()) {
                    text = "Optaget";
                    disabled = true;
                } else if (!waitlistLoaded) {
                    text = "Venteliste utilgængelig";
                    disabled = true;
                } else if (alreadyWaiting(room)) {
                    text = "Du er allerede på ventelisten";
                    disabled = true;
                } else {
                    text = "Tilmeld venteliste";
                }
            }

            const button = addText(card, "button", text, "button");
            button.type = "button";
            button.disabled = disabled;
            button.addEventListener("click", () => openBooking(room, mode));

            roomsGrid.append(card);
        }
    }

    // Nulstiller tidligere ledighed, når søgningen ændres.
    function invalidateSearch() {
        searchVersion++;
        currentSearch = null;
        availableRoomIds.clear();
        waitlistEntries = [];
        waitlistLoaded = false;
        roomsGrid.setAttribute("aria-busy", "false");
        searchButton.disabled = !roomsLoaded || rooms.length === 0;

        renderRooms();
    }

    // Udfylder lokalefilteret og vælger eventuelt lokalet fra etagekortet.
    function populateRoomFilter() {
        selectedRoomFilter.replaceChildren(
            new Option("Alle lokaler", "")
        );

        const sortedRooms = [...rooms].sort((a, b) =>
            getRoomTitle(a).localeCompare(getRoomTitle(b), "da", {
                numeric: true,
                sensitivity: "base"
            })
        );

        for (const room of sortedRooms) {
            selectedRoomFilter.add(
                new Option(getRoomTitle(room), String(room.id))
            );
        }

        const requestedRoomExists = rooms.some(room =>
            String(room.id) === requestedRoomId
        );

        selectedRoomFilter.value = requestedRoomExists
            ? requestedRoomId
            : "";

        selectedRoomFilter.disabled = rooms.length === 0;
    }

    // Henter brugeren, aktive lokaler og udstyr, før søgningen åbnes.
    async function loadRooms() {
        searchButton.disabled = true;
        floorInput.disabled = true;
        categoryInput.disabled = true;
        roomsGrid.setAttribute("aria-busy", "true");

        const stopLoading = MercLoader.start(
            "#roomsLoading",
            "Henter lokaler..."
        );

        try {
            if (!requireLogin()) return;

            currentUser = validateUser(await apiRequest("/users/CurrentUser"));

            // Alle roller kan hente aktive lokaler via dette endpoint.
            const data = await apiRequest("/rooms/getActive");

            if (!sessionIsCurrent()) return;

            if (!Array.isArray(data)) {
                throw new Error("API'et returnerede ikke en lokaleliste.");
            }

            rooms = data
                .filter(room => room.isActive === true)
                .map(room => ({
                    id: room.id,
                    name: String(room.name ?? "").trim(),
                    number: String(room.number ?? "").trim(),
                    floor: normalizeFloor(room.floor),
                    capacity: Number(room.capacity),
                    categoryId: room.category?.id ?? null,
                    categoryName:
                        String(room.category?.name ?? "").trim() ||
                        "Uden kategori"
                }));

            await loadEquipment();

            if (!sessionIsCurrent()) return;

            roomsLoaded = true;
            populateFilters();
            populateRoomFilter();
            renderRooms();

            searchMessage.textContent = rooms.length
                ? `${rooms.length} aktive lokaler hentet. Vælg tidsrum og filtre, og klik på Find lokaler.`
                : "Der er ingen aktive lokaler.";

            if (requestedRoomId) {
                const requestedRoom = rooms.find(room =>
                    String(room.id) === requestedRoomId
                );

                searchMessage.textContent = requestedRoom
                    ? `${getRoomTitle(requestedRoom)} er valgt. Vælg dato, tidsrum og antal deltagere, og klik på Find lokaler.`
                    : "Lokalet fra etagekortet er ikke tilgængeligt. Vælg et andet lokale.";
            }
        } catch (error) {
            console.error("Kunne ikke hente lokaler:", error);
            searchMessage.textContent =
                "Lokalerne kunne ikke hentes. Kontrollér backend, og genindlæs siden.";
        } finally {
            stopLoading();
            roomsGrid.setAttribute("aria-busy", "false");
            searchButton.disabled = !roomsLoaded || rooms.length === 0;
        }
    }

    // Kontrollerer ledighed og venteliste for det valgte tidsrum.
    async function searchRooms() {
        if (!roomsLoaded || !requireLogin()) return;

        validateTimes();
        if (!searchForm.reportValidity()) return;

        invalidateSearch();
        const version = searchVersion;

        // Tiderne fortolkes i browserens lokale tidszone og sendes som UTC.
        const start = new Date(`${dateInput.value}T${startInput.value}`);
        const end = new Date(`${dateInput.value}T${endInput.value}`);

        const search = {
            date: dateInput.value,
            start: startInput.value,
            end: endInput.value,
            startTime: start.getTime(),
            endTime: end.getTime(),
            startIso: start.toISOString(),
            endIso: end.toISOString(),
            roomId: selectedRoomFilter.value,
            participants: Number(participantsInput.value),
            floor: floorInput.value,
            categoryId: categoryInput.value,
            equipmentRequirements: selectedEquipmentRequirements()
        };

        searchButton.disabled = true;
        roomsGrid.setAttribute("aria-busy", "true");
        searchMessage.textContent = "Kontrollerer ledighed...";

        const stopLoading = MercLoader.start(
            "#roomsLoading",
            "Kontrollerer ledighed..."
        );

        try {
            const path =
                "/rooms/getNotBooked/" +
                encodeURIComponent(search.startIso) + "/" +
                encodeURIComponent(search.endIso);

            const [availabilityResult, waitlistResult] =
                await Promise.allSettled([
                    apiRequest(path),
                    canUseWaitlist()
                        ? apiRequest("/WaitlistEntries/getAll")
                        : Promise.resolve(null)
                ]);

            if (version !== searchVersion || !sessionIsCurrent()) return;

            if (availabilityResult.status === "rejected") {
                throw availabilityResult.reason;
            }

            if (!Array.isArray(availabilityResult.value)) {
                throw new Error("API'et returnerede ikke en lokaleliste.");
            }

            availableRoomIds = new Set(
                availabilityResult.value.map(room => String(room.id))
            );

            waitlistLoaded =
                canUseWaitlist() &&
                waitlistResult.status === "fulfilled" &&
                Array.isArray(waitlistResult.value);

            waitlistEntries = waitlistLoaded ? waitlistResult.value : [];
            currentSearch = search;

            renderRooms();

            const matches = matchingRooms();
            const availableCount = matches.filter(room =>
                availableRoomIds.has(String(room.id))
            ).length;

            searchMessage.textContent = matches.length
                ? `${matches.length} lokaler matcher filtrene: ${availableCount} ledige og ${matches.length - availableCount} optagede.`
                : "Ingen lokaler matcher dine filtre.";

            if (canUseWaitlist() && !waitlistLoaded) {
                searchMessage.textContent +=
                    " Ventelisten kunne ikke hentes. Søg igen for at tilmelde dig.";
            }
        } catch (error) {
            if (version !== searchVersion || !sessionIsCurrent()) return;

            console.error("Søgningen fejlede:", error);
            currentSearch = null;
            renderRooms();

            searchMessage.textContent =
                "Ledigheden kunne ikke kontrolleres. Prøv at søge igen.";
        } finally {
            stopLoading();

            if (version === searchVersion) {
                searchButton.disabled = false;
                roomsGrid.setAttribute("aria-busy", "false");
            }
        }
    }

    // Opdaterer tælleren for formålsfeltets antal tegn.
    function updatePurposeCounter() {
        bookingPurposeCounter.textContent =
            `${bookingPurpose.value.length} / 300 tegn`;
    }

    // Åbner en dialog med den valgte booking eller ventelistetilmelding.
    function openBooking(room, mode) {
        if (!currentSearch || !requireLogin()) return;

        if (
            mode === "waitlist" &&
            (!canUseWaitlist() || !waitlistLoaded || alreadyWaiting(room))
        ) {
            return;
        }

        validateTimes();
        if (!searchForm.reportValidity()) return;

        selectedAction = {
            room,
            mode,
            search: { ...currentSearch }
        };

        bookingForm.reset();
        bookingPurpose.setCustomValidity("");
        bookingMessage.textContent = "";
        submitButton.disabled = false;
        submitButton.textContent =
            mode === "waitlist" ? "Tilmeld venteliste" : "Send booking";

        bookingTitle.textContent = mode === "waitlist"
            ? `Venteliste til ${getRoomTitle(room)}`
            : `Book ${getRoomTitle(room)}`;

        const date = new Date(
            `${currentSearch.date}T12:00`
        ).toLocaleDateString("da-DK");

        bookingSummary.textContent =
            `${date}, kl. ${currentSearch.start}–${currentSearch.end}\n` +
            `${currentSearch.participants} deltagere\n` +
            `${room.categoryName} · ${getFloorLabel(room.floor)}` +
            (mode === "waitlist"
                ? "\nLokalet er optaget. Tilmeldingen er ikke en booking."
                : "");

        updatePurposeCounter();
        bookingDialog.showModal();
        bookingDialog.scrollTop = 0;
        bookingPurpose.focus();
        document.body.classList.add("menu-open");
    }

    // Sender booking, bookinganmodning eller ventelistetilmelding efter rolle.
    bookingForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (
            submitting ||
            submitButton.disabled ||
            !selectedAction ||
            !requireLogin()
        ) {
            return;
        }

        const action = selectedAction;

        if (action.search.startTime <= Date.now()) {
            bookingMessage.textContent =
                "Starttidspunktet er passeret. Luk dialogen, og søg igen.";
            return;
        }

        bookingPurpose.setCustomValidity(
            !bookingPurpose.value.trim()
                ? "Indtast formålet."
                : bookingPurpose.value.length > 300
                    ? "Formålet må højst være 300 tegn."
                    : ""
        );

        if (!bookingForm.reportValidity()) return;

        const commonBody = {
            roomId: action.room.id,
            participantCount: action.search.participants,
            comment: bookingPurpose.value.trim()
        };

        submitting = true;
        submitButton.disabled = true;
        closeBooking.disabled = true;
        bookingMessage.textContent = "Sender...";

        let postStarted = false;
        let keepDisabled = false;

        try {
            // Kontrollér rollen igen, inden handlingen sendes.
            currentUser = validateUser(await apiRequest("/users/CurrentUser"));

            let path;
            let body;

            if (action.mode === "waitlist") {
                if (!canUseWaitlist()) {
                    throw new Error(
                        "Kun lærere og administratorer kan bruge ventelisten."
                    );
                }

                path = "/WaitlistEntries/create";
                body = {
                    ...commonBody,
                    requestedStart: action.search.startIso,
                    requestedEnd: action.search.endIso
                };
            } else if (currentUser.role === "Student") {
                path = "/BookingRequests/create";
                body = {
                    ...commonBody,
                    bookedFrom: action.search.startIso,
                    bookedTo: action.search.endIso
                };
            } else {
                path = "/Bookings/create";
                body = {
                    ...commonBody,
                    bookingStart: action.search.startIso,
                    bookingEnd: action.search.endIso
                };
            }

            postStarted = true;
            await apiRequest(path, body);

            const confirmation = action.mode === "waitlist"
                ? "Du er tilmeldt ventelisten. Se tilmeldingen under Venteliste."
                : currentUser.role === "Student"
                    ? "Din bookinganmodning er sendt til godkendelse."
                    : "Din booking er gemt. Se den under Bookinger.";

            bookingDialog.close();

            // Gamle søgeresultater må ikke bruges til endnu en reservation.
            invalidateSearch();
            searchMessage.textContent =
                confirmation + " Søg igen for at opdatere ledigheden.";

            MercNotifications.show(confirmation);
        } catch (error) {
            if (!sessionIsCurrent()) return;

            console.error("Handlingen kunne ikke gennemføres:", error);

            const uncertain =
                postStarted &&
                (!error.status || error.status >= 500);

            keepDisabled = uncertain || error.status === 409;

            bookingMessage.textContent = uncertain
                ? "Handlingen kunne ikke bekræftes. Kontrollér Bookinger eller Venteliste, før du prøver igen, da tilmeldingen kan være gemt."
                : error.message;
        } finally {
            submitting = false;
            closeBooking.disabled = false;
            submitButton.disabled = keepDisabled;
        }
    });

    closeBooking.addEventListener("click", () => {
        if (!submitting) bookingDialog.close();
    });

    bookingDialog.addEventListener("cancel", event => {
        if (submitting) event.preventDefault();
    });

    bookingDialog.addEventListener("close", () => {
        selectedAction = null;
        document.body.classList.remove("menu-open");
    });

    bookingPurpose.addEventListener("input", () => {
        bookingPurpose.setCustomValidity(
            bookingPurpose.value.trim() ? "" : "Indtast formålet."
        );
        updatePurposeCounter();
    });

    dateInput.min = getLocalDate();
    startInput.replaceChildren(new Option("Vælg starttidspunkt", ""));

    for (let minutes = 7 * 60; minutes < 17 * 60; minutes += 5) {
        const value = formatTime(minutes);
        startInput.add(new Option(value, value));
    }

    startInput.addEventListener("input", updateEndTimeOptions);
    updateEndTimeOptions();
    updatePurposeCounter();

    searchForm.addEventListener("input", () => {
        validateTimes();
        invalidateSearch();

        if (roomsLoaded) {
            searchMessage.textContent =
                "Klik på Find lokaler for at anvende filtrene.";
        }
    });

    searchForm.addEventListener("submit", event => {
        event.preventDefault();
        searchRooms();
    });

    loadRooms();
})();