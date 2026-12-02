# H6_Svendepr-ve_Lokale_Booking

MercBooking er et lokalt HTML-, CSS- og JavaScript-projekt med en ASP.NET Core-backend og PostgreSQL-database.

## Forudsætninger

- .NET SDK 10.0 (projektet angiver SDK'en i `global.json`)
- PostgreSQL-database
- En modern browser
- Lokal HTTP-server til frontend, fx Live Server i VS Code

## Start backend

Kør fra projektroden:

```powershell
dotnet run --project .\Backend\MercBooking.Api.csproj --launch-profile http
```

Frontendens API-adresse samles i `Frontend/JavaScript/apiConfig.js` som `http://localhost:8080/api`. Dette passer til backendens Docker-konfiguration på port 8080.

Ved lokal udvikling uden Docker kan backend stadig startes med den lokale `http`-profil på `http://localhost:5265`. I så fald ændres kun `API_BASE_URL` i den fælles konfigurationsfil. Swagger og `/health/database` er tilgængelige i Development-miljøet.

## Start frontend

Åbn frontend via en lokal HTTP-server på port 5500, fx Live Server:

1. Åbn `Frontend/HTML/dashboard.html`.
2. Brug adressen `http://localhost:5500/Frontend/HTML/dashboard.html` eller den tilsvarende Live Server-adresse.

Brug ikke `file://`, fordi frontendens navigation og API-kald afhænger af en HTTP-server. Backendens CORS-konfiguration tillader både `http://localhost:5500` og `http://127.0.0.1:5500`.

## Lokal konfiguration

Backend kræver følgende konfiguration:

- `ConnectionStrings:MercBookingDb` til PostgreSQL
- `Jwt:Key`, `Jwt:Issuer` og `Jwt:Audience` til JWT-login
- `EmailSettings:*` til mailafhængige funktioner

Gem hemmeligheder lokalt via .NET user secrets eller miljøvariabler. Commit dem ikke i Git.

Bemærk: `Backend/appsettings.example.json` bruger i øjeblikket nøglen `DefaultConnection`, mens backendkode faktisk læser `MercBookingDb`. Eksempelfilen skal derfor tilpasses, hvis den bruges som opskriftsgrundlag. Der findes i øvrigt en migrationshistorik under `Backend/Migrations`.

Mailfunktionerne kræver blandt andet `EmailSettings:Host`, `Port`, `Username`, `Password`, `FromEmail` og `FromName`. Uden mailopsætning kan mailafhængige handlinger fejle.

## Projektstruktur

- `Frontend/HTML` – siderne i MercBooking
- `Frontend/CSS` – fælles og sidespecifik styling
- `Frontend/JavaScript` – sideadfærd, API-kald og fælles moduler
- `Backend/Controllers` – API-endpoints
- `Backend/Models` – databasedata og enums
- `Backend/Data` – Entity Framework-kontext
- `Backend/Services` – mail og andre backendtjenester
- `Backend/Migrations` – EF Core-databaseændringer
- `Utilities/` – DTO'er, billeder og dokumenter

## Bookingstatus

Backendens `RequestStatus` har værdierne:

- `0` / `Approved` – godkendt
- `1` / `Pending` – afventer behandling
- `2` / `Rejected` – afvist
- `3` / `Cancelled` – annulleret

Frontendens bookingmoduler genindlæser listerne via den fælles DOM-hændelse `bookings:changed`, når en behandling eller statusændring skal vises andre steder på siden.

## Kendte mangler

- "Glemt adgangskode?" på login-siden peger på en side, som endnu ikke er lavet. Der var ikke tid til at færdiggøre funktionen.
- `Frontend/HTML/accountEdit.html` er tom og er ikke færdiggjort, da der ikke var tid til det.