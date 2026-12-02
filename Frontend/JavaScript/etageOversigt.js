(() => {
    // Alle endpoint-kald på etageoversigten går gennem denne lokale backend-adresse.
    const apiUrl = API_BASE_URL;

    // Elementer til plantegningen og dialogerne for kort og lokaleoplysninger.
    const floorButtons = document.querySelectorAll("[data-floor]");
    const floorViewer = document.getElementById("floorViewer");

    const expandedDialog = document.getElementById("expandedFloorDialog");
    const expandedTitle = document.getElementById("expandedFloorTitle");
    const expandedContent = document.getElementById("expandedFloorContent");
    const closeExpanded = document.getElementById("closeExpandedFloor");

    const roomDialog = document.getElementById("mapRoomDialog");
    const roomTitle = document.getElementById("mapRoomTitle");
    const roomMessage = document.getElementById("mapRoomMessage");
    const roomContent = document.getElementById("mapRoomContent");
    const roomDetails = document.getElementById("mapRoomDetails");
    const roomEquipment = document.getElementById("mapRoomEquipment");
    const roomLogin = document.getElementById("mapRoomLogin");
    const closeRoom = document.getElementById("closeMapRoom");

    const floorNames = [
        "Stueetagen",
        "1. etage",
        "2. etage",
        "3. etage",
        "4. etage",
        "5. etage"
    ];

    // Placering i procent af hele plantegningen.
    // Kortmatchningen er statisk pr. etage: roomNumber skal matche nummeret i backendens Rooms-tab.
    // Flere lokaler og etager kan tilføjes her, når der findes nye plantegningsbilleder og backendregistreringer.
    const floorRooms = {
        1: [
            {
                // 1.01 Foyer
                mapNumber: "1.01",
                roomNumber: "A.101",
                left: 65.7,
                top: 37.8,
                width: 9,
                height: 6.2
            },
            {
                // 1.02 Pingala
                mapNumber: "1.02",
                roomNumber: "A.102",
                left: 53.6,
                top: 32.9,
                width: 11.3,
                height: 11.1
            },
            {
                // 1.03 Pascal 1
                mapNumber: "1.03",
                roomNumber: "A.103",
                left: 49,
                top: 32.9,
                width: 4.4,
                height: 11.1
            },
            {
                // 1.04 Hydraulikrum
                mapNumber: "1.04",
                roomNumber: "A.104",
                left: 41.9,
                top: 35.7,
                width: 6.8,
                height: 8.3
            },
            {
                // 1.06 Da Vinci
                mapNumber: "1.06",
                roomNumber: "A.106",
                left: 49,
                top: 12.5,
                width: 25.5,
                height: 19.7
            }
        ]
    };

    let selectedLevel = null;
    let floorLoaded = false;
    let currentLoad = null;
    let resizeObserver = null;
    let resizeCurrentMap = null;

    let mapPlaceholder = null;
    let expandTrigger = null;
    let roomTrigger = null;
    let roomRequestVersion = 0;

    // Stopper overvågningen af den tidligere plantegnings størrelse.
    function clearMapObserver() {
        resizeObserver?.disconnect();
        resizeObserver = null;
        resizeCurrentMap = null;
    }

    // Kontrollerer, om svaret hører til det aktuelle login.
    function sessionMatches(token) {
        return sessionStorage.getItem("mercBookingToken") === token;
    }

    // Fælles API-hjælper for kortdialogen; kontrollerer login, svarstatus og ændret session.
    async function fetchJson(path, token) {
        if (!sessionMatches(token)) {
            throw new Error("Dit login er ændret. Luk dialogen, og prøv igen.");
        }

        const response = await fetch(`${apiUrl}${path}`, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!sessionMatches(token)) {
            throw new Error("Dit login er ændret. Luk dialogen, og prøv igen.");
        }

        if (response.status === 401) {
            clearLogin();
            throw new Error("Dit login er udløbet. Log ind igen.");
        }

        if (!response.ok) {
            throw new Error(
                `Oplysningerne kunne ikke hentes (HTTP ${response.status}).`
            );
        }

        const data = await response.json();

        if (!sessionMatches(token)) {
            throw new Error("Dit login er ændret. Luk dialogen, og prøv igen.");
        }

        return data;
    }

    // Tilføjer en navngivet oplysning til lokaledialogen.
    function addDetail(label, value) {
        const wrapper = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");

        term.textContent = label;
        description.textContent = String(value ?? "—");

        wrapper.append(term, description);
        roomDetails.append(wrapper);
    }

    // Afgør, om et lokalesvar stadig hører til den åbne dialog.
    function roomRequestIsCurrent(version) {
        return version === roomRequestVersion && roomDialog.open;
    }

    // Viser en fejl i lokaledialogen og tilbyder login ved behov.
    function showRoomError(error) {
        roomContent.hidden = true;
        roomMessage.textContent = error instanceof TypeError
            ? "Kunne ikke kontakte backend. Luk dialogen, og prøv igen."
            : error.message;

        roomLogin.hidden = hasActiveLogin();
    }

    // Åbner et lokale fra kortet og henter dets oplysninger og udstyr.
    async function openRoom(mapping, level, trigger) {
        const version = ++roomRequestVersion;

        roomTrigger = trigger;

        roomTitle.textContent = mapping.roomNumber;
        roomMessage.textContent = "Henter lokaleoplysninger...";
        roomContent.hidden = true;
        roomLogin.hidden = true;
        roomDetails.replaceChildren();
        roomEquipment.textContent = "";

        if (!roomDialog.open) {
            roomDialog.showModal();
        }

        roomDialog.scrollTop = 0;

        if (!hasActiveLogin()) {
            roomMessage.textContent =
                "Log ind for at se lokalets oplysninger og booke.";
            roomLogin.hidden = false;
            return;
        }

        const token = sessionStorage.getItem("mercBookingToken");

        try {
            // GET /api/rooms/getActive: henter aktive lokaler, så kortnummeret kan matche lokalets ID.
            const rooms = await fetchJson("/rooms/getActive", token);

            if (!roomRequestIsCurrent(version)) return;

            if (!Array.isArray(rooms)) {
                throw new Error("Serveren returnerede ikke en lokaleliste.");
            }

            const matches = rooms.filter(room =>
                String(room.number ?? "").trim().toUpperCase() ===
                mapping.roomNumber.toUpperCase()
            );

            if (matches.length === 0) {
                roomMessage.textContent =
                    `Der blev ikke fundet et aktivt lokale med lokalenummeret ${mapping.roomNumber}.`;
                return;
            }

            if (matches.length > 1) {
                roomMessage.textContent =
                    `Flere lokaler har nummeret ${mapping.roomNumber}. Ret lokalenumrene i administrationen.`;
                return;
            }

            const room = matches[0];
            const bookingLink = document.getElementById("mapRoomBooking");
            const bookingUrl = new URL("lokaleoversigt.html", window.location.href);

            bookingUrl.searchParams.set("roomId", String(room.id));
            bookingLink.href = bookingUrl.href;

            roomTitle.textContent =
                room.name && room.name !== room.number
                    ? `${room.number} – ${room.name}`
                    : room.number;

            addDetail(
                "Placering på kortet",
                `${mapping.mapNumber} · ${floorNames[level - 1]}`
            );

            addDetail("Antal pladser", room.capacity);
            addDetail("Lokaletype", room.category?.name || "Ikke angivet");

            roomContent.hidden = false;
            roomMessage.textContent = "";
            roomEquipment.textContent = "Henter udstyr...";

            try {
                // GET /api/Equipment/getByRoomId/{id}: henter det udstyr, der er registreret på det valgte lokale.
                const equipment = await fetchJson(
                    `/Equipment/getByRoomId/${encodeURIComponent(room.id)}`,
                    token
                );

                if (!roomRequestIsCurrent(version)) return;

                if (!Array.isArray(equipment)) {
                    throw new Error("Udstyrslisten har et uventet format.");
                }

                const availableEquipment = equipment
                    .filter(item => item.quantity > 0)
                    .sort((a, b) =>
                        String(a.equipment?.name ?? "").localeCompare(
                            String(b.equipment?.name ?? ""),
                            "da"
                        )
                    );

                roomEquipment.textContent = availableEquipment.length
                    ? availableEquipment.map(item =>
                        `${item.equipment?.name || "Udstyr"}: ${item.quantity}`
                    ).join(" · ")
                    : "Intet udstyr registreret.";
            } catch (error) {
                if (!roomRequestIsCurrent(version)) return;

                if (!sessionMatches(token)) {
                    showRoomError(error);
                    return;
                }

                console.error("Kunne ikke hente udstyr:", error);

                roomEquipment.textContent =
                    "Udstyret kunne ikke hentes. Luk dialogen, og prøv igen.";
            }
        } catch (error) {
            if (!roomRequestIsCurrent(version)) return;

            console.error("Kunne ikke hente lokale:", error);
            showRoomError(error);
        }
    }

    // Flytter den eksisterende plantegning ind i en større dialog.
    function expandFloor() {
        if (expandedDialog.open || !floorLoaded) return;

        expandTrigger = floorViewer.querySelector(".floor-map-expand");

        // Kortet flyttes ind i modalen, så events og klikområder bevares.
        mapPlaceholder = document.createComment("Plantegningens placering");
        floorViewer.before(mapPlaceholder);

        expandedTitle.textContent =
            `Plantegning – ${floorNames[selectedLevel - 1]}`;

        expandedContent.append(floorViewer);
        expandedDialog.showModal();

        resizeCurrentMap?.();
    }

    // Opretter knappen, der åbner plantegningen i stor visning.
    function createExpandButton() {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "floor-map-expand";
        button.title = "Udvid plantegning";
        button.setAttribute("aria-label", "Udvid plantegning");
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-controls", "expandedFloorDialog");

        // Fast SVG-ikon med fire pile.
        button.innerHTML = `
            <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
                focusable="false"
            >
                <path d="M12 9V2m-3 3 3-3 3 3"/>
                <path d="M12 15v7m-3-3 3 3 3-3"/>
                <path d="M9 12H2m3-3-3 3 3 3"/>
                <path d="M15 12h7m-3-3 3 3-3 3"/>
            </svg>
        `;

        button.addEventListener("click", expandFloor);

        return button;
    }

    // Opbygger plantegningen med klikbare områder og størrelsestilpasning.
    function createInteractiveMap(image, level) {
        clearMapObserver();

        const map = document.createElement("div");
        map.className = "floor-map";

        // Undgå at billedets naturlige størrelse påvirker layoutet,
        // før det er tilpasset visningsområdet.
        map.style.width = "0px";
        map.style.height = "0px";

        image.className = "floor-map-image";
        map.append(image);

        const mappings = floorRooms[level] ?? [];

        for (const mapping of mappings) {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "floor-room-hotspot";
            button.style.left = `${mapping.left}%`;
            button.style.top = `${mapping.top}%`;
            button.style.width = `${mapping.width}%`;
            button.style.height = `${mapping.height}%`;

            button.title =
                `${mapping.mapNumber} – ${mapping.roomNumber}`;

            button.setAttribute(
                "aria-label",
                `Se ${mapping.roomNumber}, lokale ${mapping.mapNumber} på kortet`
            );

            button.setAttribute("aria-haspopup", "dialog");
            button.setAttribute("aria-controls", "mapRoomDialog");

            button.addEventListener("click", () => {
                openRoom(mapping, level, button);
            });

            map.append(button);
        }

        floorViewer.replaceChildren(map, createExpandButton());

        // Tilpasser kortets størrelse uden at ændre billedets proportioner.
        function resizeMap() {
            const width = floorViewer.clientWidth;
            const height = floorViewer.clientHeight;

            if (
                !width ||
                !height ||
                !image.naturalWidth ||
                !image.naturalHeight
            ) {
                return;
            }

            const scale = Math.min(
                width / image.naturalWidth,
                height / image.naturalHeight
            );

            map.style.width = `${image.naturalWidth * scale}px`;
            map.style.height = `${image.naturalHeight * scale}px`;
        }

        resizeCurrentMap = resizeMap;

        resizeObserver = new ResizeObserver(resizeMap);
        resizeObserver.observe(floorViewer);

        resizeMap();
    }

    // Indlæser den valgte etages plantegning og afbryder den forrige visning.
    function showFloor(level) {
        if (!Number.isInteger(level) || level < 1 || level > 6) {
            return;
        }

        if (
            level === selectedLevel &&
            (currentLoad !== null || floorLoaded)
        ) {
            return;
        }

        currentLoad?.dispose();
        currentLoad = null;
        clearMapObserver();

        selectedLevel = level;
        floorLoaded = false;

        const floorName = floorNames[level - 1];

        for (const button of floorButtons) {
            button.setAttribute(
                "aria-pressed",
                String(Number(button.dataset.floor) === level)
            );
        }

        floorViewer.replaceChildren();
        floorViewer.hidden = true;
        floorViewer.setAttribute("aria-busy", "true");
        floorViewer.setAttribute(
            "aria-label",
            `Plantegning: ${floorName}`
        );

        const stopLoading = MercLoader.start(
            "#floorLoading",
            `Henter plantegning: ${floorName}...`
        );

        const imagePath =
            `../../Utilities/Images/Etager/niveau-${level}.png`;

        const image = document.createElement("img");

        image.alt =
            `Plantegning med lokaler på ${floorName.toLowerCase()}`;

        // Fjerner hændelser og afslutter loaderen for denne indlæsning.
        function dispose() {
            image.removeEventListener("load", handleLoad);
            image.removeEventListener("error", handleError);
            stopLoading();
        }

        const load = { dispose };
        currentLoad = load;

        // Afslutter indlæsningen og viser resultatet.
        function finish() {
            dispose();
            currentLoad = null;
            floorViewer.hidden = false;
            floorViewer.setAttribute("aria-busy", "false");
        }

        // Viser den interaktive plantegning, når billedet er indlæst.
        function handleLoad() {
            if (currentLoad !== load) return;

            floorLoaded = true;
            finish();

            createInteractiveMap(image, level);
        }

        // Viser en genforsøgsbesked, hvis plantegningen ikke kunne hentes.
        function handleError() {
            if (currentLoad !== load) return;

            const message = document.createElement("p");
            message.className = "floor-error";
            message.setAttribute("role", "alert");
            message.textContent =
                `Plantegningen for ${floorName.toLowerCase()} kunne ikke indlæses. ` +
                "Tryk på etagen igen for at prøve igen, eller åbn PDF-oversigten.";

            floorViewer.replaceChildren(message);
            finish();
        }

        image.addEventListener("load", handleLoad);
        image.addEventListener("error", handleError);
        image.src = imagePath;
    }

    closeExpanded.addEventListener("click", () => {
        expandedDialog.close();
    });

    expandedDialog.addEventListener("close", () => {
        if (mapPlaceholder) {
            mapPlaceholder.replaceWith(floorViewer);
            mapPlaceholder = null;
        }

        resizeCurrentMap?.();

        if (expandTrigger?.isConnected) {
            expandTrigger.focus();
        }
    });

    closeRoom.addEventListener("click", () => {
        roomDialog.close();
    });

    roomDialog.addEventListener("close", () => {
        // Et sent API-svar må ikke opdatere en lukket dialog.
        roomRequestVersion++;

        if (roomTrigger?.isConnected) {
            roomTrigger.focus();
        }
    });

    for (const button of floorButtons) {
        button.setAttribute("aria-controls", "floorViewer");

        button.addEventListener("click", () => {
            showFloor(Number(button.dataset.floor));
        });
    }

    showFloor(1);
})();