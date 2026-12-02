(() => {
    const apiUrl = API_BASE_URL;
    const get = id => document.getElementById(id);

    // Elementer til lokalelisten og dens filtre og beskeder.
    const content = get("adminContent");
    const message = get("adminMessage");
    const retry = get("retryAdmin");
    const search = get("roomSearch");
    const statusFilter = get("roomStatus");
    const count = get("roomCount");
    const tableBody = get("roomsTableBody");

    // Elementer til formularen, der opretter og redigerer lokaler.
    const editor = get("roomEditor");
    const form = get("roomEditorForm");
    const editorTitle = get("editorTitle");
    const editorMessage = get("editorMessage");
    const saveButton = get("saveRoom");

    const nameInput = get("roomName");
    const numberInput = get("roomNumber");
    const floorInput = get("roomFloor");
    const capacityInput = get("roomCapacity");
    const categoryInput = get("roomCategory");
    const activeInput = get("roomActive");
    const activeField = get("activeField");

    // Indlæste data og tilstand for lokalernes administration.
    let rooms = [];
    let categories = [];
    let editingId = null;
    let busy = false;
    let loading = false;
    let isAdmin = false;

    // Fjerner login og sender brugeren til login-siden.
    function redirectToLogin() {
        clearLogin();
        window.location.replace("login.html");
    }

        // Sender administrative API-kald og kontrollerer login og svar.
        // Alle kald herunder kræver typisk Admin; backend godkender den enkelte handling yderligere.
        async function api(path, method = "GET", body, readResponse = false) {
            if (!hasActiveLogin()) {
                redirectToLogin();
                throw new Error("Du skal logge ind igen.");
            }

            const token = sessionStorage.getItem("mercBookingToken");
            const headers = {
                Authorization: `Bearer ${token}`
            };

            if (body !== undefined) {
                headers["Content-Type"] = "application/json";
            }

            const response = await fetch(`${apiUrl}${path}`, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body)
            });

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                throw new Error("Dit login er ændret. Genindlæs siden.");
            }

            if (response.status === 401) {
                redirectToLogin();
                throw new Error("Din session er udløbet.");
            }

            if (response.status === 403) {
                throw new Error("Du har ikke adgang til denne handling.");
            }

            if (response.status === 409) {
                throw new Error(
                    "Handlingen er i konflikt med eksisterende data. " +
                    "Elementet kan eksempelvis være knyttet til bookinger."
                );
            }

            if (!response.ok) {
                throw new Error(`Handlingen mislykkedes (HTTP ${response.status}).`);
            }

            if (response.status === 204) {
                return null;
            }

            if (method !== "GET" && !readResponse) {
                return;
            }
            const data = await response.json();

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                throw new Error("Dit login er ændret. Genindlæs siden.");
            }

            return data;
    }

    // Omdanner forbindelsesfejl og serverfejl til en læsbar besked.
    function errorText(error) {
        return error instanceof TypeError
            ? "Kunne ikke kontakte serveren."
            : error.message;
    }

    // Tilføjer en celle med tekst til en tabelrække.
    function addCell(row, text) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
        return cell;
    }

    // Filtrerer og viser lokalernes oplysninger og handlinger i tabellen.
    function renderRooms() {
        tableBody.replaceChildren();

        const query = search.value.trim().toLocaleLowerCase("da-DK");

        const visible = rooms
            .filter(room => {
                const matchesSearch = [
                    room.name,
                    room.number,
                    room.floor
                ].some(value =>
                    String(value ?? "")
                        .toLocaleLowerCase("da-DK")
                        .includes(query)
                );

                const matchesStatus =
                    statusFilter.value === "all" ||
                    (statusFilter.value === "active" && room.isActive) ||
                    (statusFilter.value === "inactive" && !room.isActive);

                return matchesSearch && matchesStatus;
            })
            .sort((a, b) =>
                String(a.name).localeCompare(String(b.name), "da", {
                    numeric: true,
                    sensitivity: "base"
                })
            );

        count.textContent = `Viser ${visible.length} af ${rooms.length} lokaler.`;

        if (visible.length === 0) {
            const row = document.createElement("tr");
            const cell = addCell(
                row,
                rooms.length
                    ? "Ingen lokaler matcher dine filtre."
                    : "Der er ingen lokaler endnu."
            );
            cell.colSpan = 6;
            tableBody.append(row);
            return;
        }

        for (const room of visible) {
            const row = document.createElement("tr");
            const nameCell = document.createElement("td");

            const name = document.createElement("strong");
            name.className = "admin-room-name";
            name.textContent = room.name;

            const number = document.createElement("span");
            number.className = "admin-room-number";
            number.textContent = `Nr. ${room.number || "—"}`;

            nameCell.append(name, number);
            row.append(nameCell);

            addCell(row, floorValue(room.floor) || room.floor || "—");
            addCell(row, `${room.capacity} pladser`);
            addCell(row, room.category?.name || "Uden kategori");

            const statusCell = addCell(row, "");
            const badge = document.createElement("span");
            badge.className = room.isActive
                ? "admin-status admin-status-active"
                : "admin-status admin-status-inactive";
            badge.textContent = room.isActive ? "Aktiv" : "Inaktiv";
            statusCell.append(badge);

            const actionCell = addCell(row, "");
            const actions = document.createElement("div");
            actions.className = "admin-row-actions";

            const edit = document.createElement("button");
            edit.type = "button";
            edit.textContent = "Rediger";
            edit.setAttribute("aria-label", `Rediger ${room.name}`);
            edit.addEventListener("click", () => openEditor(room));

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "admin-remove-user";
            remove.textContent = "Slet";
            remove.setAttribute("aria-label", `Slet ${room.name}`);
            remove.addEventListener("click", () => deleteRoom(room));

            actions.append(edit, remove);
            actionCell.append(actions);
            tableBody.append(row);
        }
    }

    // Kontrollerer administratoradgang og henter lokaler og lokaletyper.
    async function loadAdmin(successMessage = "") {
        if (loading) return;

        loading = true;
        isAdmin = false;
        content.hidden = true;
        retry.hidden = true;
        message.textContent = successMessage
            ? `${successMessage} Opdaterer listen...`
            : "Henter administration...";
        content.setAttribute("aria-busy", "true");
        const stopLoading = MercLoader.start(
            "#adminLoading",
            "Henter administration..."
        );

        try {
            const user = await api("/users/CurrentUser");

            if (user.role !== "Admin") {
                message.textContent = "Kun administratorer har adgang til siden.";
                return;
            }

            isAdmin = true;

            const [roomData, categoryData] = await Promise.all([
                api("/rooms/getAll"),
                api("/Categories/getAll")
            ]);

            if (!Array.isArray(roomData) || !Array.isArray(categoryData)) {
                throw new Error("Serveren returnerede ikke de forventede lister.");
            }

            rooms = roomData;
            categories = categoryData;

            renderRooms();
            content.hidden = false;

            const categoryNotice = categories.length === 0
                ? "Der mangler lokaletyper. Et lokale kræver en lokaletype."
                : "";

            message.textContent = [successMessage, categoryNotice]
                .filter(Boolean)
                .join(" ");

            get("createRoom").disabled = categories.length === 0;
        } catch (error) {
            console.error("Kunne ikke hente administration:", error);

            message.textContent = successMessage
                ? `${successMessage} Listen kunne dog ikke opdateres. Prøv igen.`
                : errorText(error);

            retry.hidden = false;
        } finally {
            loading = false;
            content.setAttribute("aria-busy", "false");
            stopLoading();
        }
    }

    // Elementer og tilstand for udstyr i lokaleeditoren.
    const equipmentList = get("roomEquipmentList");
    const equipmentMessage = get("roomEquipmentMessage");
    const retryEquipment = get("retryRoomEquipment");

    let equipmentReady = false;
    let equipmentLoadVersion = 0;
    let roomEquipmentRows = [];
    let roomSaveUncertain = false;

    // Viser udstyrstyperne og de antal, der er knyttet til lokalet.
    function renderEquipment(types, assignments) {
        equipmentList.replaceChildren();

        const sortedTypes = [...types].sort((a, b) =>
            a.name.localeCompare(b.name, "da", {
                numeric: true,
                sensitivity: "base"
            })
        );

        for (const equipment of sortedTypes) {
            const assignment = assignments.find(item =>
                String(item.equipment.id) === String(equipment.id)
            );

            const row = document.createElement("div");
            row.className = "admin-equipment-row";

            const label = document.createElement("label");
            label.htmlFor = `roomEquipment-${equipment.id}`;
            label.textContent = equipment.name;

            const input = document.createElement("input");
            input.id = label.htmlFor;
            input.type = "number";
            input.min = "0";
            input.max = "2147483647";
            input.step = "1";
            input.required = true;
            input.value = String(assignment?.quantity ?? 0);
            input.dataset.equipmentId = String(equipment.id);
            input.setAttribute("aria-label", `Antal: ${equipment.name}`);

            row.append(label, input);
            equipmentList.append(row);
        }
    }

    // Henter og kontrollerer udstyrsdata til den åbne lokaleeditor.
    async function loadEditorEquipment() {
        const version = ++equipmentLoadVersion;
        const roomId = editingId;

        equipmentReady = false;
        saveButton.disabled = true;
        retryEquipment.hidden = true;
        equipmentList.replaceChildren();
        equipmentMessage.textContent = "Henter udstyr...";

        try {
            const [types, assignments] = await Promise.all([
                api("/Equipment/getAll"),
                roomId === null
                    ? Promise.resolve([])
                    : api("/RoomEquipment/getAll")
            ]);

            if (
                version !== equipmentLoadVersion ||
                !editor.open ||
                editingId !== roomId
            ) {
                return;
            }

            if (
                !Array.isArray(types) ||
                !Array.isArray(assignments) ||
                types.some(item =>
                    !Number.isInteger(item.id) ||
                    item.id <= 0 ||
                    typeof item.name !== "string"
                )
            ) {
                throw new Error("Udstyrsdata har et uventet format.");
            }

            roomEquipmentRows = assignments.filter(item =>
                String(item.room?.id) === String(roomId)
            );

            // Undgå at skjule eksisterende udstyr eller overskrive dubletter.
            const seenTypes = new Set();

            for (const item of roomEquipmentRows) {
                const equipmentId = String(item.equipment?.id);

                if (
                    !Number.isInteger(item.id) ||
                    !Number.isInteger(item.quantity) ||
                    item.quantity < 0 ||
                    !types.some(type => String(type.id) === equipmentId) ||
                    seenTypes.has(equipmentId)
                ) {
                    throw new Error(
                        "Lokalet har udstyrsdata, som skal kontrolleres i backend."
                    );
                }

                seenTypes.add(equipmentId);
            }

            renderEquipment(types, roomEquipmentRows);

            equipmentReady = true;
            equipmentMessage.textContent = types.length
                ? ""
                : "Der er endnu ikke oprettet udstyrstyper.";
        } catch (error) {
            if (version !== equipmentLoadVersion || !editor.open) return;

            console.error("Kunne ikke hente udstyr:", error);
            equipmentMessage.textContent =
                `${errorText(error)} Udstyret skal hentes, før du gemmer.`;

            retryEquipment.hidden = false;
        } finally {
            if (version === equipmentLoadVersion && editor.open) {
                saveButton.disabled =
                    busy ||
                    !equipmentReady ||
                    roomSaveUncertain ||
                    categories.length === 0;
            }
        }
    }

    // Samler de indtastede antal for hver udstyrstype.
    function readEquipmentSelection() {
        return [...equipmentList.querySelectorAll("[data-equipment-id]")]
            .map(input => ({
                equipmentId: Number(input.dataset.equipmentId),
                quantity: Number(input.value)
            }));
    }

    // Opretter, opdaterer eller fjerner lokalets udstyrstilknytninger.
    async function saveRoomEquipment(roomId, selection) {
        // Hent den aktuelle tilstand, også hvis et tidligere forsøg
        // kun fik gemt nogle af ændringerne.
        const allAssignments = await api("/RoomEquipment/getAll");

        if (!Array.isArray(allAssignments)) {
            throw new Error("Udstyrslisten kunne ikke læses.");
        }

        const assignments = allAssignments.filter(item =>
            String(item.room?.id) === String(roomId)
        );

        for (const selected of selection) {
            const existing = assignments.filter(item =>
                String(item.equipment?.id) === String(selected.equipmentId)
            );

            if (existing.length > 1) {
                throw new Error(
                    "Der findes flere tilknytninger af samme udstyr. Jonas skal kontrollere dem."
                );
            }

            const assignment = existing[0];

            if (selected.quantity === 0) {
                if (assignment) {
                    await api(
                        `/RoomEquipment/delete/${assignment.id}`,
                        "DELETE"
                    );
                }

                continue;
            }

            const body = {
                roomId,
                equipmentId: selected.equipmentId,
                quantity: selected.quantity
            };

            if (!assignment) {
                await api("/RoomEquipment/create", "POST", body);
            } else if (assignment.quantity !== selected.quantity) {
                await api(
                    `/RoomEquipment/update/${assignment.id}`,
                    "PUT",
                    body
                );
            }
        }
    }

    const newEquipmentName = get("newEquipmentName");
    const createEquipmentButton = get("createEquipmentType");
    const equipmentCreateMessage = get("equipmentCreateMessage");

    let creatingEquipment = false;

    // Opretter en udstyrstype og bevarer de indtastede udstyrsantal.
    async function createEquipmentType() {
        if (busy || creatingEquipment || !isAdmin || !equipmentReady) {
            return;
        }

        const name = newEquipmentName.value.trim();

        if (!name) {
            newEquipmentName.setCustomValidity("Indtast navnet på udstyret.");
            newEquipmentName.reportValidity();
            return;
        }

        newEquipmentName.setCustomValidity("");

        // Bevar brugerens antal, mens listen over typer opdateres.
        const selection = readEquipmentSelection();
        const originalSaveText = saveButton.textContent;

        creatingEquipment = true;
        setEditorBusy(true);

        // Lås også de nye kontroller, uanset hvordan setEditorBusy er lavet.
        newEquipmentName.disabled = true;
        createEquipmentButton.disabled = true;
        retryEquipment.disabled = true;

        equipmentList.querySelectorAll("input").forEach(input => {
            input.disabled = true;
        });

        equipmentCreateMessage.textContent = "Opretter udstyrstype...";

        let postStarted = false;
        let created = false;

        try {
            const types = await api("/Equipment/getAll");

            if (!Array.isArray(types)) {
                throw new Error("Udstyrslisten kunne ikke læses.");
            }

            const normalizedName = name.toLocaleLowerCase("da-DK");

            const alreadyExists = types.some(type =>
                String(type.name).trim().toLocaleLowerCase("da-DK") ===
                normalizedName
            );

            if (alreadyExists) {
                equipmentCreateMessage.textContent =
                    "Der findes allerede en udstyrstype med det navn.";
                return;
            }

            postStarted = true;

            await api("/Equipment/create", "POST", { name });

            created = true;
            newEquipmentName.value = "";

            const updatedTypes = await api("/Equipment/getAll");

            if (
                !Array.isArray(updatedTypes) ||
                updatedTypes.some(type =>
                    !Number.isInteger(type.id) ||
                    type.id <= 0 ||
                    typeof type.name !== "string"
                )
            ) {
                throw new Error("Den opdaterede udstyrsliste kunne ikke læses.");
            }

            // Brug de indtastede antal frem for at hente dem fra databasen.
            const preservedAssignments = selection.map(item => ({
                equipment: { id: item.equipmentId },
                quantity: item.quantity
            }));

            renderEquipment(updatedTypes, preservedAssignments);

            equipmentMessage.textContent = "";
            equipmentCreateMessage.textContent =
                `"${name}" er oprettet. Angiv antal, og gem lokalet.`;
        } catch (error) {
            console.error("Kunne ikke oprette udstyrstype:", error);

            equipmentCreateMessage.textContent = created
                ? "Udstyrstypen er oprettet, men listen kunne ikke opdateres. Gem dine øvrige ændringer, og åbn lokaleeditoren igen."
                : postStarted
                    ? "Oprettelsen kunne ikke bekræftes. Gem dine øvrige ændringer, og åbn lokaleeditoren igen for at kontrollere listen, før du forsøger igen."
                    : errorText(error);
        } finally {
            creatingEquipment = false;
            setEditorBusy(false);

            saveButton.textContent = originalSaveText;
            saveButton.disabled =
                !equipmentReady ||
                roomSaveUncertain ||
                categories.length === 0;

            newEquipmentName.disabled = false;
            createEquipmentButton.disabled = false;
            retryEquipment.disabled = false;

            equipmentList.querySelectorAll("input").forEach(input => {
                input.disabled = false;
            });
        }
    }

    createEquipmentButton.addEventListener("click", createEquipmentType);

    newEquipmentName.addEventListener("input", () => {
        newEquipmentName.setCustomValidity("");
        equipmentCreateMessage.textContent = "";
    });

    // Enter i dette felt opretter udstyrstypen i stedet for at gemme lokalet.
    newEquipmentName.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            createEquipmentType();
        }
    });

    retryEquipment.addEventListener("click", () => {
        if (!busy) {
            loadEditorEquipment();
        }
    });

    editor.addEventListener("close", () => {
        // Ignorer et gammelt svar, hvis dialogen lukkes under indlæsning.
        equipmentLoadVersion++;
    });

    editor.addEventListener("cancel", event => {
        if (busy) {
            event.preventDefault();
        }
    });

    // Åbner lokaleeditoren til et eksisterende lokale eller et nyt.
    function openEditor(room = null) {
        if (!isAdmin || busy) return;

        form.reset();
        newEquipmentName.value = "";
        newEquipmentName.setCustomValidity("");
        equipmentCreateMessage.textContent = "";
        editorMessage.textContent = "";
        editingId = room?.id ?? null;
        roomSaveUncertain = false;

        for (const input of [nameInput, numberInput, floorInput]) {
            input.setCustomValidity("");
        }

        categoryInput.replaceChildren(new Option("Vælg lokaletype", ""));

        for (const category of categories) {
            const name = String(category.name ?? "").trim();

            if (!name) continue;

            categoryInput.add(new Option(name, String(category.id)));
        }

        editorTitle.textContent = room ? "Rediger lokale" : "Opret lokale";
        saveButton.textContent = room ? "Gem ændringer" : "Opret lokale";
        activeField.hidden = !room;

        nameInput.value = room?.name ?? "";
        numberInput.value = room?.number ?? "";
        populateFloors(room?.floor);
        capacityInput.value = room?.capacity ?? 1;
        categoryInput.value = room?.category?.id == null
            ? ""
            : String(room.category.id);
        activeInput.checked = room?.isActive ?? true;

        saveButton.disabled = categories.length === 0;

        if (!categories.length) {
            editorMessage.textContent =
                "Der skal oprettes en lokaletype, før formularen kan gemmes.";
        }

        editor.showModal();
        editor.scrollTop = 0;
        nameInput.focus();
        loadEditorEquipment();
    }
    
    // Oversætter kendte etagebetegnelser til editorens fælles værdier.
    function floorValue(value) {
        const text = String(value ?? "").trim().toLowerCase();

        const aliases = {
            "0": "Stue",
            "stue": "Stue",
            "stueetage": "Stue",
            "stueetagen": "Stue",
            "ground floor": "Stue",
            "first floor": "1",
            "second floor": "2",
            "third floor": "3",
            "fourth floor": "4",
            "fifth floor": "5"
        };

        if (Object.hasOwn(aliases, text)) {
            return aliases[text];
        }

        const match = text.match(/^([1-5])(?:\.?\s*etage)?$/);

        return match ? match[1] : "";
    }

    // Udfylder etagevalget med eksisterende databasebetegnelser.
    function populateFloors(selectedFloor) {
        const labels = [
            ["Stue", "Stueetagen"],
            ["1", "1. etage"],
            ["2", "2. etage"],
            ["3", "3. etage"],
            ["4", "4. etage"],
            ["5", "5. etage"]
        ];

        floorInput.replaceChildren(new Option("Vælg etage", ""));

        for (const [key, label] of labels) {
            // Genbrug den eksisterende databasebetegnelse for etagen.
            const existing = rooms.find(room => floorValue(room.floor) === key);
            const value = existing ? String(existing.floor) : key;

            floorInput.add(new Option(label, value));
        }

        const selectedKey = floorValue(selectedFloor);
        const index = labels.findIndex(([key]) => key === selectedKey);

        floorInput.selectedIndex = index >= 0 ? index + 1 : 0;
    }

    // Låser eller åbner lokaleeditorens felter under en handling.
    function setEditorBusy(value) {
        busy = value;

        for (const control of form.querySelectorAll("input, select, button")) {
            control.disabled = value;
        }
    }

    // Lukker kun lokaleeditoren, når den ikke er optaget.
    function closeEditor() {
        if (!busy) editor.close();
    }

    form.addEventListener("input", event => {
        if (
            event.target instanceof HTMLInputElement ||
            event.target instanceof HTMLSelectElement
        ) {
            event.target.setCustomValidity("");
        }
        editorMessage.textContent = "";
    });

    // Gemmer først lokalet og derefter det valgte udstyr.
    form.addEventListener("submit", async event => {
        event.preventDefault();

        if (
            busy ||
            !isAdmin ||
            !equipmentReady ||
            roomSaveUncertain
        ) {
            return;
        }

        for (const input of [nameInput, numberInput, floorInput]) {
            input.setCustomValidity(
                input.value.trim() ? "" : "Udfyld feltet."
            );
        }

        if (!form.reportValidity()) return;

        const updating = editingId !== null;
        const equipmentSelection = readEquipmentSelection();

        const body = {
            name: nameInput.value.trim(),
            number: numberInput.value.trim(),
            floor: floorInput.value.trim(),
            capacity: Number(capacityInput.value),
            categoryId: Number(categoryInput.value)
        };

        if (updating) {
            body.isActive = activeInput.checked;
        }

        let roomSaved = false;

        setEditorBusy(true);
        retryEquipment.disabled = true;

        equipmentList.querySelectorAll("input").forEach(input => {
            input.disabled = true;
        });

        editorMessage.textContent = "Gemmer lokale...";

        try {
            if (updating) {
                await api(
                    `/rooms/update/${encodeURIComponent(editingId)}`,
                    "PUT",
                    body
                );

                roomSaved = true;
            } else {
                const createdRoom = await api(
                    "/rooms/Create",
                    "POST",
                    body,
                    true
                );

                if (
                    !createdRoom ||
                    !Number.isInteger(createdRoom.id) ||
                    createdRoom.id <= 0
                ) {
                    throw new Error(
                        "Serveren returnerede ikke det oprettede lokale-id."
                    );
                }

                // Behold id'et, hvis udstyret fejler bagefter.
                // Et nyt forsøg må ikke oprette endnu et lokale.
                editingId = createdRoom.id;
                roomSaved = true;

                editorTitle.textContent = "Rediger lokale";
                saveButton.textContent = "Gem ændringer";
                activeField.hidden = false;
                activeInput.checked = true;
            }

            editorMessage.textContent = "Gemmer udstyr...";

            await saveRoomEquipment(editingId, equipmentSelection);

            editor.close();

            await loadAdmin(
                updating
                    ? "Lokalet og udstyret er opdateret."
                    : "Lokalet er oprettet med det valgte udstyr."
            );
        } catch (error) {
            console.error("Kunne ikke gemme lokale og udstyr:", error);

            if (roomSaved) {
                editorMessage.textContent =
                    "Lokalet er gemt, men ikke alle udstyrsændringer kunne bekræftes. " +
                    "Du kan trykke Gem ændringer igen. Vi henter først den aktuelle " +
                    `udstyrsliste, så allerede gemte tilknytninger genbruges. ${errorText(error)}`;
            } else {
                // Ved et uklart svar fra lokaleoprettelsen kender vi ikke id'et.
                // Blokér gentagelse, så der ikke oprettes et ekstra lokale.
                roomSaveUncertain = true;

                editorMessage.textContent =
                    `${errorText(error)} Luk dialogen, og opdater lokalelisten ` +
                    "for at kontrollere, om ændringen blev gemt, før du prøver igen.";
            }
        } finally {
            setEditorBusy(false);
            retryEquipment.disabled = false;

            equipmentList.querySelectorAll("input").forEach(input => {
                input.disabled = false;
            });

            saveButton.disabled =
                !equipmentReady ||
                roomSaveUncertain ||
                categories.length === 0;
        }
    });

    // Beder om bekræftelse og sletter det valgte lokale.
    async function deleteRoom(room) {
        if (!isAdmin || busy) return;

        const confirmed = await MercConfirm.ask({
            title: "Slet lokale?",
            message:
                `Lokale: ${room.name}\n` +
                `Nummer: ${room.number || "—"}\n` +
                `Etage: ${room.floor || "—"}\n` +
                `Type: ${room.category?.name || "Uden kategori"}\n\n` +
                "Lokalet bliver slettet. Handlingen kan ikke fortrydes. " +
                "Du kan i stedet gøre lokalet inaktivt via Rediger.",
            confirmText: "Ja, slet",
            cancelText: "Behold lokale",
            danger: true
        });

        if (!confirmed) return;

        busy = true;
        message.textContent = "Sletter lokale...";

        try {
            await api(
                `/rooms/Delete/${encodeURIComponent(room.id)}`,
                "DELETE"
            );

            busy = false;
            await loadAdmin(`Lokalet ${room.name} er slettet.`);
            MercNotifications.show("Lokalet er slettet.");
        } catch (error) {
            console.error("Kunne ikke slette lokale:", error);

            message.textContent =
                `${errorText(error)} Hvis lokalet bruges af bookinger, ` +
                "kan du i stedet gøre det inaktivt via Rediger.";
        } finally {
            busy = false;
        }
    }

    get("createRoom").addEventListener("click", () => openEditor());
    get("closeEditor").addEventListener("click", closeEditor);
    get("cancelEditor").addEventListener("click", closeEditor);

    search.addEventListener("input", renderRooms);
    statusFilter.addEventListener("change", renderRooms);
    retry.addEventListener("click", () => loadAdmin());

    // Elementer og tilstand til administration af brugere.
    const usersContent = get("usersContent");
    const usersMessage = get("usersMessage");
    const usersTableBody = get("usersTableBody");
    const userSearch = get("userSearch");
    const reloadUsers = get("reloadUsers");

    let users = [];
    let currentAdminId = null;
    let usersBusy = false;

    // Dialog og felter til redigering af en brugers oplysninger.
    const userEditor = get("userEditor");
    const userEditorForm = get("userEditorForm");
    const editUsername = get("editUsername");
    const editUserEmail = get("editUserEmail");
    const userEditorMessage = get("userEditorMessage");
    const saveUserButton = get("saveUser");
    const closeUserEditorButton = get("closeUserEditor");
    const cancelUserEditorButton = get("cancelUserEditor");

    let editingUser = null;
    let savingUser = false;

    // Åbner editoren med den valgte brugers navn og e-mail.
    function openUserEditor(user) {
        if (usersBusy || savingUser || userEditor.open) return;

        editingUser = user;

        userEditorForm.reset();
        editUsername.setCustomValidity("");

        editUsername.value = user.username ?? "";
        editUserEmail.value = user.email ?? "";

        userEditorMessage.textContent = "";
        get("userEditorTitle").textContent =
            `Rediger bruger: ${user.username}`;

        userEditor.showModal();
        editUsername.focus();
    }

    // Lukker kun brugereditoren, når oplysningerne ikke er ved at blive gemt.
    function closeUserEditor() {
        if (savingUser) return;

        userEditor.close();
    }

    // Låser brugereditorens kontroller, mens en ændring gemmes.
    function setUserEditorBusy(value) {
        savingUser = value;

        editUsername.disabled = value;
        editUserEmail.disabled = value;
        saveUserButton.disabled = value;
        closeUserEditorButton.disabled = value;
        cancelUserEditorButton.disabled = value;

        saveUserButton.textContent = value
            ? "Gemmer..."
            : "Gem ændringer";

        userEditorForm.setAttribute("aria-busy", String(value));
    }

    closeUserEditorButton.addEventListener("click", closeUserEditor);
    cancelUserEditorButton.addEventListener("click", closeUserEditor);

    userEditor.addEventListener("cancel", event => {
        if (savingUser) {
            event.preventDefault();
        }
    });

    userEditor.addEventListener("close", () => {
        editingUser = null;
        userEditorForm.reset();
        editUsername.setCustomValidity("");
        userEditorMessage.textContent = "";
    });

    editUsername.addEventListener("input", () => {
        editUsername.setCustomValidity("");
        userEditorMessage.textContent = "";
    });

    editUserEmail.addEventListener("input", () => {
        userEditorMessage.textContent = "";
    });

    // Gemmer det redigerede brugernavn og den redigerede e-mailadresse.
    userEditorForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (savingUser || usersBusy || !editingUser) return;

        editUsername.value = editUsername.value.trim();
        editUserEmail.value = editUserEmail.value.trim();

        editUsername.setCustomValidity(
            editUsername.value ? "" : "Indtast et brugernavn."
        );

        if (!userEditorForm.reportValidity()) return;

        const user = editingUser;
        const payload = {
            username: editUsername.value,
            email: editUserEmail.value
        };

        usersBusy = true;
        reloadUsers.disabled = true;
        setUserEditorBusy(true);
        renderUsers();

        userEditorMessage.textContent = "Gemmer brugeroplysninger...";

        let saved = false;

        try {
            await api(
                `/users/update/${encodeURIComponent(user.id)}`,
                "PUT",
                payload
            );

            user.username = payload.username;
            user.email = payload.email;

            saved = true;
        } catch (error) {
            userEditorMessage.textContent =
                `${errorText(error)} Kontrollér oplysningerne i brugerlisten, ` +
                "hvis du er i tvivl om, hvorvidt ændringen blev gemt.";
        } finally {
            usersBusy = false;
            reloadUsers.disabled = false;
            setUserEditorBusy(false);
            renderUsers();
        }

        if (saved) {
            userEditor.close();

            usersMessage.textContent =
                `Oplysningerne for ${user.username} er blevet opdateret.`;

            MercNotifications.show("Brugeroplysningerne er gemt.");
        }
    });

    const roleLabels = {
        Student: "Elev",
        Teacher: "Lærer",
        Admin: "Administrator"
    };

    // Lukker alle åbne adgangskodemenuer i brugertabellen.
    function closeAdminPasswordMenus() {
        for (const dropdown of usersTableBody.querySelectorAll(
            ".admin-password-dropdown"
        )) {
            dropdown.querySelector(".admin-password-menu").hidden = true;

            dropdown.querySelector(".admin-password-toggle")
                .setAttribute("aria-expanded", "false");
        }
    }

    document.addEventListener("click", event => {
        if (!event.target.closest(".admin-password-dropdown")) {
            closeAdminPasswordMenus();
        }
    });

    window.addEventListener("resize", () => {
        closeAdminPasswordMenus();
        });

        document.addEventListener("scroll", event => {
            // Tillad scrolling inde i selve menuen.
            if (
                event.target instanceof Element &&
                event.target.closest(".admin-password-menu")
            ) {
                return;
            }

            closeAdminPasswordMenus();
        }, true);

    // Filtrerer og viser brugere med rollevalg og administrative handlinger.
    function renderUsers() {
        usersTableBody.replaceChildren();

        const query = userSearch.value.trim().toLocaleLowerCase("da-DK");

        const visibleUsers = users
            .filter(user =>
                [user.username, user.email].some(value =>
                    String(value ?? "")
                        .toLocaleLowerCase("da-DK")
                        .includes(query)
                )
            )
            .sort((a, b) => {
                const aIsSelf = Number(a.id) === currentAdminId;
                const bIsSelf = Number(b.id) === currentAdminId;

                // Egen konto altid øverst.
                if (aIsSelf !== bIsSelf) {
                    return aIsSelf ? -1 : 1;
                }

                return String(a.username).localeCompare(
                    String(b.username),
                    "da",
                    { numeric: true, sensitivity: "base" }
                );
            });

        if (!visibleUsers.length) {
            const row = document.createElement("tr");
            const cell = addCell(row, "Ingen brugere matcher din søgning.");
            cell.colSpan = 4;
            usersTableBody.append(row);
            return;
        }

        for (const user of visibleUsers) {
            const row = document.createElement("tr");
            const isSelf = Number(user.id) === currentAdminId;

            const usernameCell = addCell(row, user.username);

            if (isSelf) {
                const note = document.createElement("small");
                note.className = "admin-own-label";
                note.textContent = " (din konto)";
                usernameCell.append(note);
            }

            addCell(row, user.email);

            const roleCell = addCell(row, "");
            const field = document.createElement("div");
            field.className = "form-field";

            const select = document.createElement("select");
            select.setAttribute("aria-label", `Rolle for ${user.username}`);

            for (const [value, label] of Object.entries(roleLabels)) {
                select.add(new Option(label, value));
            }

            const knownRole = Object.hasOwn(roleLabels, user.role);
            select.value = knownRole ? user.role : "";

            field.append(select);
            roleCell.append(field);

            const actionCell = addCell(row, "");
            const actions = document.createElement("div");
            actions.className = "admin-row-actions";

            const save = document.createElement("button");
            save.type = "button";
            save.textContent = "Gem rolle";
            save.setAttribute("aria-label", `Gem rolle for ${user.username}`);

            row.classList.toggle("admin-own-account", isSelf);

            select.disabled = usersBusy || isSelf || !knownRole;
            save.disabled = true;

            select.addEventListener("change", () => {
                save.disabled = usersBusy || select.value === user.role;
            });

            save.addEventListener("click", () => {
                updateUserRole(user, select.value);
            });

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.textContent = "Rediger";
            editButton.disabled = usersBusy;

            editButton.setAttribute(
                "aria-label",
                `Rediger ${user.username}`
            );

            editButton.addEventListener("click", () => {
                openUserEditor(user);
            });

            const changePasswordButton = document.createElement("button");
            changePasswordButton.type = "button";
            changePasswordButton.textContent = "Skift adgangskode";
            changePasswordButton.disabled = usersBusy;

            changePasswordButton.setAttribute(
                "aria-label",
                `Skift adgangskode for ${user.username}`
            );

            changePasswordButton.addEventListener("click", () => {
                openAdminPasswordDialog(user, "change", passwordToggle);
            });

            const resetPasswordButton = document.createElement("button");
            resetPasswordButton.type = "button";
            resetPasswordButton.textContent = "Nulstil via mail";
            resetPasswordButton.disabled = usersBusy;

            resetPasswordButton.setAttribute(
                "aria-label",
                `Nulstil adgangskode via mail for ${user.username}`
            );

            resetPasswordButton.addEventListener("click", () => {
                openAdminPasswordDialog(user, "reset", passwordToggle);
            });

            // Rolle og dens gem-knap placeres sammen.
            field.classList.add("admin-role-editor");
            field.append(save);

            // Tilpasser rollefeltets bredde til den valgte rolle.
            function resizeRoleSelect() {
                const label = select.selectedOptions[0]?.textContent || "Vælg rolle";

                // Plads til teksten samt dropdown-pilen.
                select.style.width = `${label.length + 7}ch`;
            }

            resizeRoleSelect();
            select.addEventListener("change", resizeRoleSelect);

            // Øvrige handlinger placeres i sidste kolonne.
            editButton.classList.add("admin-edit-user");

            const passwordDropdown = document.createElement("div");
            passwordDropdown.className = "admin-password-dropdown";

            const passwordToggle = document.createElement("button");
            passwordToggle.type = "button";
            passwordToggle.className = "admin-password-toggle";
            passwordToggle.textContent = "Adgangskode ▾";
            passwordToggle.disabled = usersBusy;
            passwordToggle.setAttribute("aria-expanded", "false");
            passwordToggle.setAttribute(
                "aria-label",
                `Adgangskodehandlinger for ${user.username}`
            );

            const passwordMenu = document.createElement("div");
            passwordMenu.id = `passwordActions-${user.id}`;
            passwordMenu.className = "admin-password-menu";
            passwordMenu.hidden = true;

            passwordToggle.setAttribute("aria-controls", passwordMenu.id);

            // Lukker brugerens adgangskodemenu og gendanner eventuelt fokus.
            function closePasswordMenu(restoreFocus = false) {
                passwordMenu.hidden = true;
                passwordToggle.setAttribute("aria-expanded", "false");

                if (restoreFocus) {
                    passwordToggle.focus();
                }
            }

// Placerer adgangskodemenuen inden for skærmens synlige område.
function positionPasswordMenu() {
    const bounds = passwordToggle.getBoundingClientRect();
    const menuBounds = passwordMenu.getBoundingClientRect();

    const margin = 12;
    const gap = 6;

    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;

    const left = Math.max(
        margin,
        Math.min(
            bounds.right - menuBounds.width,
            viewportWidth - menuBounds.width - margin
        )
    );

    let top = bounds.bottom + gap;

    if (
        top + menuBounds.height > viewportHeight - margin &&
        bounds.top - gap - menuBounds.height >= margin
    ) {
        top = bounds.top - gap - menuBounds.height;
    }

    top = Math.max(
        margin,
        Math.min(top, viewportHeight - menuBounds.height - margin)
    );

        passwordMenu.style.left = `${left}px`;
        passwordMenu.style.top = `${top}px`;
    }

    passwordToggle.addEventListener("click", () => {
        const shouldOpen = passwordMenu.hidden;

        closeAdminPasswordMenus();

        if (!shouldOpen) return;

        passwordMenu.style.visibility = "hidden";
        passwordMenu.hidden = false;

        positionPasswordMenu();

        passwordMenu.style.visibility = "";
        passwordToggle.setAttribute("aria-expanded", "true");
    });

            passwordDropdown.addEventListener("keydown", event => {
                if (event.key === "Escape" && !passwordMenu.hidden) {
                    event.preventDefault();
                    event.stopPropagation();
                    closePasswordMenu(true);
                }
            });

            passwordDropdown.addEventListener("focusout", event => {
                if (!passwordDropdown.contains(event.relatedTarget)) {
                    closePasswordMenu();
                }
            });

            // Luk menuen, når en af handlingerne vælges.
            passwordMenu.addEventListener("click", event => {
                if (event.target.closest("button")) {
                    closePasswordMenu();
                }
            });

            passwordMenu.append(
                changePasswordButton,
                resetPasswordButton
            );

            passwordDropdown.append(passwordToggle, passwordMenu);
            actions.append(editButton, passwordDropdown);

            // Administratorer kan fjerne elever og lærere, men ikke sig selv eller andre administratorer.
            if (!isSelf && user.role !== "Admin") {
                const removeButton = document.createElement("button");
                removeButton.type = "button";
                removeButton.className = "admin-remove-user";
                removeButton.textContent = "Fjern";
                removeButton.disabled = usersBusy;
                removeButton.setAttribute("aria-label", `Fjern ${user.username}`);

                removeButton.addEventListener("click", () => {
                    deleteUser(user);
                });

                actions.append(removeButton);
            }            
            actionCell.append(actions);

            usersTableBody.append(row);
        }
    }

    // Kontrollerer administratorrollen og henter brugerlisten.
    async function loadUsers() {
        if (usersBusy) return;

        usersBusy = true;
        reloadUsers.disabled = true;
        usersMessage.textContent = "Henter brugere...";
        usersContent.setAttribute("aria-busy", "true");
       renderUsers();

        const stopLoading = MercLoader.start(
            "#adminLoading",
            "Henter administration..."
        );

        try {
            const currentUser = await api("/users/CurrentUser");

            if (currentUser.role !== "Admin") {
                usersContent.hidden = true;
                return;
            }

            currentAdminId = Number(currentUser.id);
            usersContent.hidden = false;

            const data = await api("/users/getAll");

            if (!Array.isArray(data)) {
                throw new Error("Serveren returnerede ikke en brugerliste.");
            }

            users = data;
            usersMessage.textContent = `Der er ${users.length} brugere.`;
       } catch (error) {
            usersContent.hidden = false;
            usersMessage.textContent = errorText(error);
        } finally {
            usersBusy = false;
            reloadUsers.disabled = false;
            usersContent.setAttribute("aria-busy", "false");
            renderUsers();
            stopLoading();
        }
    }

    // Bekræfter og gemmer en ændring af en brugers rolle.
    async function updateUserRole(user, newRole) {
        if (
            usersBusy ||
            !Object.hasOwn(roleLabels, newRole) ||
            newRole === user.role ||
            Number(user.id) === currentAdminId
        ) {
            return;
        }

        const confirmed = await MercConfirm.ask({
            title: "Skift brugerrolle?",
            message:
                `Bruger: ${user.username}\n` +
                `Nuværende rolle: ${roleLabels[user.role] || user.role}\n` +
                `Ny rolle: ${roleLabels[newRole]}\n\n` +
                "Ændringen påvirker brugerens adgang til funktioner på hjemmesiden.",
            confirmText: "Gem rolle",
            cancelText: "Fortryd"
        });

        if (!confirmed) return;

        usersBusy = true;
        reloadUsers.disabled = true;
        renderUsers();
        usersMessage.textContent = "Gemmer rolle...";

        try {
            await api(
                `/users/updateRole/${encodeURIComponent(user.id)}` +
                `?newRole=${encodeURIComponent(newRole)}`,
                "PUT"
            );

            user.role = newRole;

            usersMessage.textContent =
                `Rollen for ${user.username} er ændret til ${roleLabels[newRole]}. ` +
                "Brugeren skal logge ud og ind igen for at få rollen i sit login-token.";
        } catch (error) {
            usersMessage.textContent =
                `${errorText(error)} Opdater brugerlisten for at kontrollere rollen.`;
        } finally {
            usersBusy = false;
            reloadUsers.disabled = false;
            renderUsers();
        }
    }

    // Bekræfter og fjerner en bruger, der må slettes.
    async function deleteUser(user) {
        if (
            usersBusy ||
            Number(user.id) === currentAdminId ||
            user.role === "Admin"
        ) {
            return;
        }

        const confirmed = await MercConfirm.ask({
            title: "Fjern bruger?",
            message:
                `Bruger: ${user.username}\n` +
                `E-mail: ${user.email || "Ingen e-mail"}\n` +
                `Rolle: ${roleLabels[user.role] || user.role}\n\n` +
                "Brugeren bliver fjernet og kan ikke længere logge ind. " +
                "Handlingen kan ikke fortrydes.",
            confirmText: "Ja, fjern",
            cancelText: "Behold bruger",
            danger: true
        });

        if (!confirmed) return;

        usersBusy = true;
        reloadUsers.disabled = true;
        renderUsers();
        usersMessage.textContent = "Fjerner bruger...";

        try {
            await api(
                `/users/Delete/${encodeURIComponent(user.id)}`,
                "DELETE"
            );

            users = users.filter(item => item.id !== user.id);

            usersMessage.textContent =
                `${user.username} er fjernet. Der er nu ${users.length} brugere.`;

            MercNotifications.show("Brugeren er fjernet.");
        } catch (error) {
            console.error("Kunne ikke fjerne bruger:", error);

            usersMessage.textContent =
                `${errorText(error)} Opdater brugerlisten for at kontrollere, ` +
                "om brugeren blev fjernet.";
        } finally {
            usersBusy = false;
            reloadUsers.disabled = false;
            renderUsers();
        }
    }

    // Dialog, felter og tilstand til ændring eller nulstilling af adgangskoder.
    const adminPasswordDialog = get("adminPasswordDialog");
    const adminPasswordForm = get("adminPasswordForm");
    const adminPasswordFields = get("adminPasswordFields");
    const adminPasswordAccount = get("adminPasswordAccount");

    // Felter til den nye adgangskode og visning af dens indhold.
    const adminNewPassword = get("adminNewPassword");
    const adminRepeatPassword = get("adminRepeatPassword");
    const adminShowPassword = get("adminShowPassword");

    // Beskeder om validering og serverens svar samt knappen til handlingen.
    const adminPasswordMatch = get("adminPasswordMatch");
    const adminPasswordAvailability = get("adminPasswordAvailability");
    const submitAdminPassword = get("submitAdminPassword");

    // Holder styr på handlingen, den valgte bruger og usikre resultater.
    let adminPasswordMode = null;
    let adminPasswordTrigger = null;
    let adminPasswordUser = null;
    let adminPasswordUncertain = false;

    // Kontrollerer adgangskodekravene og styrer dialogens gem-knap.
    function validateAdminPassword() {
        const password = adminNewPassword.value;
        const repeated = adminRepeatPassword.value;

        const requirements = [
            {
                id: "adminPasswordLength",
                valid: [...password].length >= 8,
                label: "Mindst 8 tegn"
            },
            {
                id: "adminPasswordUppercase",
                valid: /\p{Lu}/u.test(password),
                label: "Mindst ét stort bogstav"
            },
            {
                id: "adminPasswordSpecial",
                valid: /[\p{P}\p{S}]/u.test(password),
                label: "Mindst ét specialtegn"
            }
        ];

        for (const requirement of requirements) {
            const item = get(requirement.id);

            item.classList.toggle("is-valid", requirement.valid);
            item.textContent = requirement.valid
                ? `${requirement.label} — opfyldt`
                : requirement.label;
        }

        adminNewPassword.setCustomValidity(
            password && !requirements.every(item => item.valid)
                ? "Adgangskoden skal opfylde alle tre krav."
                : ""
        );

        const matches = password === repeated;

        adminRepeatPassword.setCustomValidity(
            repeated && !matches ? "Adgangskoderne skal være ens." : ""
        );

        if (!repeated) {
            adminPasswordMatch.textContent = "";
            adminPasswordMatch.removeAttribute("data-matches");
        } else {
            adminPasswordMatch.dataset.matches = String(matches);
            adminPasswordMatch.textContent = matches
                ? "Adgangskoderne er ens."
                : "Adgangskoderne er ikke ens.";
        }

        submitAdminPassword.disabled =
            usersBusy ||
            adminPasswordUncertain ||
            (adminPasswordMode === "change" &&
                (!password ||
                    !requirements.every(item => item.valid) ||
                    password !== repeated));
    }

    // Åbner adgangskodedialogen for den valgte bruger og handling.
    function openAdminPasswordDialog(user, mode, trigger) {
        if (
            usersBusy ||
            adminPasswordDialog.open ||
            !["change", "reset"].includes(mode)
        ) {
            return;
        }

        closeAdminPasswordMenus();

        adminPasswordMode = mode;
        adminPasswordTrigger = trigger;
        adminPasswordUncertain = false;

        adminPasswordForm.reset();
        adminPasswordAvailability.textContent = "";

        if (adminPasswordAccount) {
            adminPasswordAccount.value = user.username ?? "";
        }

        adminNewPassword.type = "password";
        adminRepeatPassword.type = "password";
        adminNewPassword.setCustomValidity("");
        adminRepeatPassword.setCustomValidity("");

        const isReset = mode === "reset";

        adminPasswordFields.hidden = isReset;
        adminPasswordFields.disabled = isReset;

        get("adminPasswordTitle").textContent = isReset
            ? "Nulstil adgangskode via mail"
            : "Skift brugerens adgangskode";

        get("adminPasswordDescription").textContent = isReset
            ? "Ved nulstilling erstattes brugerens adgangskode med en " +
            "genereret adgangskode, som sendes til den registrerede e-mailadresse."
            : "Vælg en ny adgangskode til brugeren. " +
            "Den nuværende adgangskode vises ikke.";

        get("adminPasswordUsername").textContent =
            user.username || "Ukendt bruger";

        get("adminPasswordEmail").textContent =
            user.email || "Ingen e-mailadresse registreret";

        submitAdminPassword.textContent = isReset
            ? "Nulstil og send mail"
            : "Gem adgangskode";

        adminPasswordUser = user;

        validateAdminPassword();
        adminPasswordDialog.showModal();

        if (isReset) {
            get("cancelAdminPassword").focus();
        } else {
            adminNewPassword.focus();
        }
    }

    adminNewPassword.addEventListener("input", validateAdminPassword);
    adminRepeatPassword.addEventListener("input", validateAdminPassword);

    adminShowPassword.addEventListener("change", () => {
        const type = adminShowPassword.checked ? "text" : "password";

        adminNewPassword.type = type;
        adminRepeatPassword.type = type;
    });

    get("closeAdminPassword").addEventListener("click", () => {
        if (!usersBusy) adminPasswordDialog.close();
    });

    get("cancelAdminPassword").addEventListener("click", () => {
        if (!usersBusy) adminPasswordDialog.close();
    });

    adminPasswordDialog.addEventListener("cancel", event => {
        if (usersBusy) event.preventDefault();
    });

    adminPasswordDialog.addEventListener("close", () => {
        adminPasswordForm.reset();

        adminNewPassword.type = "password";
        adminRepeatPassword.type = "password";
        adminNewPassword.setCustomValidity("");
        adminRepeatPassword.setCustomValidity("");

        adminPasswordMatch.textContent = "";
        adminPasswordMatch.removeAttribute("data-matches");
        adminPasswordMode = null;
        adminPasswordUser = null;
        adminPasswordUncertain = false;

        if (adminPasswordTrigger?.isConnected) {
            adminPasswordTrigger.focus();
        }

        adminPasswordTrigger = null;
    });

    // Ændrer adgangskoden eller anmoder om nulstilling via e-mail.
    adminPasswordForm.addEventListener("submit", async event => {
        event.preventDefault();

        const user = adminPasswordUser;
        if (!user || usersBusy || adminPasswordUncertain) return;

        const isReset = adminPasswordMode === "reset";

        if (isReset && !String(user.email ?? "").trim()) {
            adminPasswordAvailability.textContent =
                "Brugeren har ingen e-mailadresse. Tilføj en e-mailadresse før nulstilling.";
            return;
        }

        if (!isReset) {
            validateAdminPassword();
            if (!adminPasswordForm.reportValidity()) return;
        }

        const newPassword = adminNewPassword.value;

        adminPasswordAvailability.textContent = "";
        usersBusy = true;
        submitAdminPassword.disabled = true;
        adminPasswordFields.disabled = true;
        get("closeAdminPassword").disabled = true;
        get("cancelAdminPassword").disabled = true;
        renderUsers();

        try {
            if (isReset) {
                await api(
                    `/users/ResetPassword/${encodeURIComponent(user.id)}`,
                    "PUT"
                );
            } else {
                await api(
                    `/users/changepassword/${encodeURIComponent(user.id)}`,
                    "PUT",
                    { oldPassword: "", newPassword }
                );
            }

            adminPasswordDialog.close();

            usersMessage.textContent = isReset
                ? `En mail med ny adgangskode er sendt til ${user.username}.`
                : `Adgangskoden for ${user.username} er ændret.`;

            MercNotifications.show(
                isReset ? "Mailen er sendt." : "Adgangskoden er ændret."
            );
        } catch (error) {
            console.error("Kunne ikke ændre adgangskode:", error);
            if (isReset) {
                adminPasswordUncertain = true;
                adminPasswordAvailability.textContent =
                    "Nulstillingen kunne ikke bekræftes. Adgangskoden kan allerede " +
                    "være ændret, selvom mailen ikke blev sendt. Kontrollér med " +
                    "brugeren, før du forsøger igen.";
            } else {
                adminPasswordAvailability.textContent =
                    `${errorText(error)} Kontrollér med brugeren, før du prøver igen.`;
            }
        } finally {
            usersBusy = false;
            adminPasswordFields.disabled = isReset;
            get("closeAdminPassword").disabled = false;
            get("cancelAdminPassword").disabled = false;
            renderUsers();
            if (adminPasswordDialog.open) validateAdminPassword();
        }
    });

    userSearch.addEventListener("input", renderUsers);
    reloadUsers.addEventListener("click", loadUsers);

    // Skifter mellem administration af lokaler og brugere.
    function changeAdminView(view) {
        closeAdminPasswordMenus();
        const showRooms = view === "rooms";

        get("roomsView").hidden = !showRooms;
        get("usersView").hidden = showRooms;
        get("adminPageTitle").textContent = showRooms ? "Lokaler" : "Brugere";
        get("adminPageDescription").textContent = showRooms
            ? "Administrér skolens lokaler."
            : "Se skolens brugere og ændr deres roller.";

        get("showRooms").setAttribute("aria-pressed", String(showRooms));
        get("showUsers").setAttribute("aria-pressed", String(!showRooms));
    }

    get("showRooms").addEventListener("click", () => {
        changeAdminView("rooms");
    });

    get("showUsers").addEventListener("click", () => {
        changeAdminView("users");
    });

    changeAdminView("rooms");

    loadUsers();
    loadAdmin();
})();