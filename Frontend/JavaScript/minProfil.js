(() => {
    const get = id => document.getElementById(id);
    const apiUrl = `${API_BASE_URL}/users`;

    // Elementer til profilvisningen og formularerne for brugeroplysninger og kode.
    const content = get("profileContent");
    const message = get("profileMessage");
    const retry = get("retryProfile");
    const editButton = get("editProfile");

    const editor = get("profileEditor");
    const editForm = get("profileEditForm");
    const editUsername = get("editProfileUsername");
    const editEmail = get("editProfileEmail");
    const editMessage = get("profileEditMessage");

    const passwordForm = get("profilePasswordForm");
    const passwordUsername = get("profilePasswordUsername");
    const oldPassword = get("profileOldPassword");
    const newPassword = get("profileNewPassword");
    const repeatPassword = get("profileRepeatPassword");
    const showPassword = get("profileShowPassword");
    const passwordMessage = get("profilePasswordMessage");

    const roleLabels = {
        Student: "Elev",
        Teacher: "Lærer",
        Admin: "Administrator"
    };

    let currentUser = null;
    let profileToken = null;
    let loading = false;
    let saving = false;

    // Fjerner login og sender brugeren til login-siden.
    function redirectToLogin() {
        clearLogin();
        window.location.replace("login.html");
    }

    // Kontrollerer, at svaret stadig tilhører det aktuelle login.
    function sessionMatches(token) {
        return sessionStorage.getItem("mercBookingToken") === token;
    }

    // Sikrer, at den indlæste profil tilhører den aktuelle session.
    function requireProfileSession() {
        if (!hasActiveLogin()) {
            redirectToLogin();
            throw new Error("Log ind igen for at fortsætte.");
        }

        if (!currentUser || !sessionMatches(profileToken)) {
            throw new Error("Dit login er ændret. Genindlæs siden.");
        }
    }

    // Sender en profilforespørgsel og håndterer login- og serverfejl.
    // Endpointet bestemmer, om brugeren henter data eller ændrer profil eller adgangskode.
    async function request(path, token, method = "GET", body) {
        const headers = {
            Authorization: `Bearer ${token}`
        };

        if (body !== undefined) {
            headers["Content-Type"] = "application/json";
        }

        const response = await fetch(`${apiUrl}${path}`, {
            method,
            headers,
            cache: "no-store",
            body: body === undefined ? undefined : JSON.stringify(body)
        });

        if (!sessionMatches(token)) {
            throw new Error("Dit login er ændret. Genindlæs siden.");
        }

        if (response.status === 401) {
            redirectToLogin();
            throw new Error("Din session er udløbet.");
        }

        if (!response.ok) {
            let detail = "";

            // Vis læsbare fejl, men ikke interne serverfejl.
            if ([400, 403, 404, 409, 422].includes(response.status)) {
                const text = await response.text();

                try {
                    const data = JSON.parse(text);

                    if (typeof data === "string") {
                        detail = data;
                    } else if (data?.errors) {
                        detail = Object.values(data.errors)
                            .flat()
                            .join(" ");
                    } else {
                        detail = data?.detail || data?.title || "";
                    }
                } catch {
                    if (!text.trimStart().startsWith("<")) {
                        detail = text;
                    }
                }
            }

            if (!sessionMatches(token)) {
                throw new Error("Dit login er ændret. Genindlæs siden.");
            }

            throw new Error(
                detail ||
                `Handlingen kunne ikke bekræftes (HTTP ${response.status}).`
            );
        }

        if (method !== "GET") return;

        const data = await response.json();

        if (!sessionMatches(token)) {
            throw new Error("Dit login er ændret. Genindlæs siden.");
        }

        return data;
    }

    // Giver en læsbar besked ved forbindelsesfejl eller andre fejl.
    function errorText(error) {
        return error instanceof TypeError
            ? "Forbindelsen blev afbrudt. Ændringen kunne ikke bekræftes."
            : error.message;
    }

    // Viser den indlæste brugers profiloplysninger.
    function renderProfile() {
        const roleLabel = roleLabels[currentUser.role];

        get("profileName").textContent = currentUser.username;
        get("profileUsername").textContent = currentUser.username;
        get("profileRole").textContent = roleLabel;
        get("profileRoleDetail").textContent = roleLabel;

        get("profileEmail").textContent =
            currentUser.email?.trim() || "Ikke angivet";

        get("profileAvatar").textContent = [...currentUser.username.trim()]
            .slice(0, 2)
            .join("")
            .toLocaleUpperCase("da-DK");
    }

    // Opdaterer brugerens navn i navigationen efter en profilændring.
    function updateHeaderName() {
        const header = get("headerUsername");

        if (header && currentUser && sessionMatches(profileToken)) {
            header.textContent = currentUser.username;
        }
    }

    // Henter og kontrollerer profilen for den indloggede bruger.
    async function loadProfile() {
        if (loading || saving) return;

        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        const token = sessionStorage.getItem("mercBookingToken");
        loading = true;
        currentUser = null;
        profileToken = null;

        content.hidden = true;
        content.setAttribute("aria-busy", "true");
        retry.hidden = true;
        retry.disabled = true;
        editButton.disabled = true;
        message.textContent = "";

        let stopLoading = () => {};

        try {
            stopLoading = MercLoader.start(
                "#profileLoading",
                "Henter din profil..."
            );

            const user = await request("/CurrentUser", token);

            if (
                !user ||
                !Number.isInteger(user.id) ||
                user.id <= 0 ||
                typeof user.username !== "string" ||
                !user.username.trim() ||
                !Object.hasOwn(roleLabels, user.role)
            ) {
                throw new Error("Backend returnerede uventede brugeroplysninger.");
            }

            currentUser = {
                ...user,
                email: typeof user.email === "string" ? user.email : ""
            };

            profileToken = token;

            renderProfile();
            content.hidden = false;
            editButton.disabled = false;
        } catch (error) {
            if (!sessionMatches(token)) return;

            message.textContent = "Din profil kunne ikke hentes. Prøv igen.";
            retry.hidden = false;
        } finally {
            stopLoading();
            loading = false;
            retry.disabled = false;
            content.setAttribute("aria-busy", "false");
        }
    }

    // Kontrollerer kravene til den nye adgangskode og gentagelsen.
    function validatePasswords() {
        const password = newPassword.value;

        const requirements = [
            {
                id: "profilePasswordLength",
                valid: [...password].length >= 8,
                label: "Mindst 8 tegn"
            },
            {
                id: "profilePasswordUppercase",
                valid: /\p{Lu}/u.test(password),
                label: "Mindst ét stort bogstav"
            },
            {
                id: "profilePasswordSpecial",
                valid: /[\p{P}\p{S}]/u.test(password),
                label: "Mindst ét specialtegn"
            }
        ];

        for (const item of requirements) {
            const element = get(item.id);
            element.classList.toggle("is-valid", item.valid);
            element.textContent = item.valid
                ? `${item.label} — opfyldt`
                : item.label;
        }

        let passwordError = "";

        if (password && !requirements.every(item => item.valid)) {
            passwordError = "Adgangskoden skal opfylde alle tre krav.";
        } else if (password && password === oldPassword.value) {
            passwordError =
                "Den nye adgangskode skal være forskellig fra den nuværende.";
        }

        newPassword.setCustomValidity(passwordError);

        repeatPassword.setCustomValidity(
            repeatPassword.value && repeatPassword.value !== password
                ? "Adgangskoderne skal være ens."
                : ""
        );
    }

    // Rydder adgangskodefelterne og gendanner skjult visning.
    function resetPasswordForm() {
        passwordForm.reset();
        passwordUsername.value = currentUser?.username ?? "";

        for (const input of [oldPassword, newPassword, repeatPassword]) {
            input.type = "password";
            input.setCustomValidity("");
        }

        validatePasswords();
    }

    // Låser eller åbner profilformularerne, mens en ændring gemmes.
    function setSaving(value) {
        saving = value;
        editor.setAttribute("aria-busy", String(value));

        for (const control of editor.querySelectorAll("input, button")) {
            control.disabled = value;
        }

        editButton.disabled = value;
    }

    editButton.addEventListener("click", () => {
        if (loading || saving || editor.open) return;

        try {
            requireProfileSession();
        } catch (error) {
            message.textContent = error.message;
            return;
        }

        editForm.reset();
        editUsername.setCustomValidity("");
        editUsername.value = currentUser.username;
        editEmail.value = currentUser.email;

        editMessage.textContent = "";
        passwordMessage.textContent = "";
        resetPasswordForm();

        editor.showModal();
        editUsername.focus();
    });

    // Lukker kun editoren, når der ikke gemmes en ændring.
    function closeEditor() {
        if (!saving) editor.close();
    }

    get("closeProfileEditor").addEventListener("click", closeEditor);
    get("cancelProfileEditor").addEventListener("click", closeEditor);

    editor.addEventListener("cancel", event => {
        if (saving) event.preventDefault();
    });

    editor.addEventListener("close", () => {
        editForm.reset();
        editUsername.setCustomValidity("");
        resetPasswordForm();

        editMessage.textContent = "";
        passwordMessage.textContent = "";

        if (!content.hidden) editButton.focus();
    });

    editForm.addEventListener("input", () => {
        editUsername.setCustomValidity("");
        editMessage.textContent = "";
    });

    passwordForm.addEventListener("input", () => {
        validatePasswords();
        passwordMessage.textContent = "";
    });

    showPassword.addEventListener("change", () => {
        const type = showPassword.checked ? "text" : "password";

        for (const input of [oldPassword, newPassword, repeatPassword]) {
            input.type = type;
        }
    });

    // Gemmer ændringer i brugerens navn og e-mail.
    editForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (saving) return;

        editUsername.value = editUsername.value.trim();
        editEmail.value = editEmail.value.trim();

        editUsername.setCustomValidity(
            editUsername.value ? "" : "Indtast dit brugernavn."
        );

        if (!editForm.reportValidity()) return;

        try {
            requireProfileSession();
        } catch (error) {
            editMessage.textContent = error.message;
            return;
        }

        const token = profileToken;
        const payload = {
            username: editUsername.value,
            email: editEmail.value
        };

        setSaving(true);
        get("saveProfile").textContent = "Gemmer...";
        editMessage.textContent = "Gemmer oplysninger...";

        try {
            await request(
                `/update/${encodeURIComponent(currentUser.id)}`,
                token,
                "PUT",
                payload
            );

            currentUser = { ...currentUser, ...payload };
            renderProfile();
            updateHeaderName();

            passwordUsername.value = currentUser.username;

            editMessage.textContent = "Dine oplysninger er gemt.";
            message.textContent = "Dine oplysninger er opdateret.";
        } catch (error) {
            if (!sessionMatches(token)) {
                editor.close();
                content.hidden = true;
                message.textContent = "Dit login er ændret. Genindlæs siden.";
                return;
            }

            editMessage.textContent =
                `${errorText(error)} Kontrollér profilen før et nyt forsøg.`;
        } finally {
            setSaving(false);
            get("saveProfile").textContent = "Gem oplysninger";
        }
    });

    // Sender den nuværende og den nye adgangskode til backend.
    passwordForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (saving) return;

        validatePasswords();
        if (!passwordForm.reportValidity()) return;

        try {
            requireProfileSession();
        } catch (error) {
            passwordMessage.textContent = error.message;
            return;
        }

        const token = profileToken;
        const payload = {
            oldPassword: oldPassword.value,
            newPassword: newPassword.value
        };

        setSaving(true);
        get("saveProfilePassword").textContent = "Gemmer...";
        passwordMessage.textContent = "Ændrer adgangskode...";

        try {
            await request(
                `/changepassword/${encodeURIComponent(currentUser.id)}`,
                token,
                "PUT",
                payload
            );

            resetPasswordForm();
            passwordMessage.textContent = "Din adgangskode er ændret.";
        } catch (error) {
            if (!sessionMatches(token)) {
                editor.close();
                content.hidden = true;
                message.textContent = "Dit login er ændret. Genindlæs siden.";
                return;
            }

            passwordMessage.textContent = errorText(error);
        } finally {
            setSaving(false);
            get("saveProfilePassword").textContent = "Skift adgangskode";
        }
    });

    retry.addEventListener("click", loadProfile);
    loadProfile();
})();