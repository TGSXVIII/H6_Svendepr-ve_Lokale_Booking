namespace MercBooking.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WaitlistEntriesController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IEmailService _emailService;

    public WaitlistEntriesController(AppDbContext context, IEmailService emailService)
    {
        _context = context;
        _emailService = emailService;
    }

    // GET: api/WaitlistEntries
    [Authorize(Roles = "Teacher,Admin")]
    [HttpGet("getAll")]
    public async Task<IActionResult> GetAll()
    {
        var entries = await _context.WaitlistEntries
            .Include(w => w.User)
            .Include(w => w.Room)
            .Include(w => w.Room.Category)
            .Select(w => new WaitlistEntryGetDTO
            {
                Id = w.Id,
                User = new UserGetDTO
                {
                    Id = w.User.Id,
                    Username = w.User.Username,
                    Email = w.User.Email,
                    Role = w.User.role.ToString()
                },
                Room = new RoomGetDTO
                {
                    Id = w.Room.Id,
                    Name = w.Room.Name,
                    Capacity = w.Room.Capacity,
                    floor = w.Room.floor,
                    number = w.Room.number,
                    isActive = w.Room.isActive,
                    Category = new CategoryGetDTO
                    {
                        Id = w.Room.Category.Id,
                        Name = w.Room.Category.Name
                    }
                },
                RequestedStart = w.RequestedStart,
                RequestedEnd = w.RequestedEnd,
                Comment = w.Comment,
                ParticipantCount = w.ParticipantCount,
                Status = w.status,
                CreatedAt = w.CreatedAt,
                UpdatedAt = w.UpdatedAt
            })
            .ToListAsync();

        return Ok(entries);
    }

    // GET: api/WaitlistEntries/5
    [Authorize(Roles = "Teacher,Admin")]
    [HttpGet("getById/{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        if (id <= 0)
            return BadRequest("Ugyldigt venteliste-ID.");

        var entry = await _context.WaitlistEntries
            .Where(w => w.Id == id)
            .Include(w => w.User)
            .Include(w => w.Room)
            .Include(w => w.Room.Category)
            .Select(w => new WaitlistEntryGetDTO
            {
                Id = w.Id,
                User = new UserGetDTO
                {
                    Id = w.User.Id,
                    Username = w.User.Username,
                    Email = w.User.Email,
                    Role = w.User.role.ToString()
                },
                Room = new RoomGetDTO
                {
                    Id = w.Room.Id,
                    Name = w.Room.Name,
                    Capacity = w.Room.Capacity,
                    floor = w.Room.floor,
                    number = w.Room.number,
                    isActive = w.Room.isActive,
                    Category = new CategoryGetDTO
                    {
                        Id = w.Room.Category.Id,
                        Name = w.Room.Category.Name
                    }
                },

                RequestedStart = w.RequestedStart,
                RequestedEnd = w.RequestedEnd,
                Comment = w.Comment,
                ParticipantCount = w.ParticipantCount,
                Status = w.status,
                CreatedAt = w.CreatedAt,
                UpdatedAt = w.UpdatedAt
            })
            .FirstOrDefaultAsync();

        if (entry == null)
            return NotFound("Venteliste entry blev ikke fundet.");

        return Ok(entry);
    }

    // POST: api/WaitlistEntries
    [Authorize(Roles = "Teacher,Admin")]
    [HttpPost("create")]
    public async Task<IActionResult> Create(WaitlistEntryCreateDTO dto)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        var user = await _context.Users.FindAsync(userId);
        if (user == null)
            return BadRequest("Bruger findes ikke.");

        var room = await _context.Rooms.FindAsync(dto.RoomId);
        if (room == null)
            return BadRequest("Rum findes ikke.");

        if (dto.RequestedStart >= dto.RequestedEnd)
            return BadRequest("Sluttidspunktet skal være efter starttidspunktet.");

        if (dto.ParticipantCount <= 0)
            return BadRequest("Antallet af deltagere skal være større end 0.");

        if (!room.isActive)
            return BadRequest("Der kan ikke oprettes en venteliste til et inaktivt lokale.");

        var newEntry = new WaitlistEntries
        {
            UserId = userId,
            User = user,
            RoomId = dto.RoomId,
            Room = room,
            RequestedStart = dto.RequestedStart,
            RequestedEnd = dto.RequestedEnd,
            Comment = dto.Comment,
            ParticipantCount = dto.ParticipantCount,
            status = WaitlistStatus.Pending,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.WaitlistEntries.Add(newEntry);
        await _context.SaveChangesAsync();

        bool emailSent = true;
        try
        {
            await _emailService.SendEmailAsync(
                user.Email,
                "Venteliste oprettet - MercBooking",
                $"""
                <h2>Du er blevet tilføjet til ventelisten</h2>
                <p>Rum: {room.Name}</p>
                <p>Start: {TimeZoneInfo.ConvertTimeFromUtc(newEntry.RequestedStart, TimeZoneInfo.Local)}</p>
                <p>Slut: {TimeZoneInfo.ConvertTimeFromUtc(newEntry.RequestedEnd, TimeZoneInfo.Local)}</p>
                <p>Antal deltagere: {newEntry.ParticipantCount}</p>
                <p>Status: Afventer</p>
                """
            );
        }
        catch
        {
            emailSent = false;
        }

        return CreatedAtAction(
            nameof(GetById),
            new { id = newEntry.Id },
            new
            {
                Id = newEntry.Id,
                EmailSent = emailSent,
                Message = emailSent
                    ? "Venteliste oprettet og en mail er sendt til dig."
                    : "Venteliste oprettet, men mailen fejlede i at blive sendt."
            }
        );
    }

    // PUT: api/WaitlistEntries/update/5
    [Authorize(Roles = "Teacher,Admin")]
    [HttpPut("update/{id}")]
    public async Task<IActionResult> Update(int id, WaitlistEntryUpdateDTO dto)
    {
        if (id <= 0)
            return BadRequest("Ugyldigt venteliste-ID.");

        var entry = await _context.WaitlistEntries
            .Include(w => w.User)
            .Include(w => w.Room)
            .FirstOrDefaultAsync(w => w.Id == id);

        if (entry == null)
            return NotFound("Venteliste entry blev ikke fundet.");

        int actualUserId = int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
        string userRole = User.FindFirst(ClaimTypes.Role)!.Value;

        if (entry.UserId != actualUserId && userRole != "Admin")
        {
            return StatusCode(403, "Du har ikke tilladelse til at opdatere denne venteliste.");
        }

        DateTime oldStart = DateTime.MinValue;
        if (entry.RequestedStart != dto.RequestedStart && dto.RequestedStart != DateTime.MinValue)
            oldStart = entry.RequestedStart;

        DateTime oldEnd = DateTime.MinValue;
        if (entry.RequestedEnd != dto.RequestedEnd && dto.RequestedEnd != DateTime.MinValue)
            oldEnd = entry.RequestedEnd;

        var room = await _context.Rooms.FindAsync(dto.RoomId);
        if (room == null)
            return BadRequest("Rum findes ikke.");
        
        if (dto.RoomId != 0)
        {
            if (!room.isActive)
                return BadRequest("Der kan ikke vælges et inaktivt lokale.");
                

            entry.RoomId = dto.RoomId;
            entry.Room = room;
        }
        entry.RequestedStart = dto.RequestedStart != DateTime.MinValue ? dto.RequestedStart : entry.RequestedStart;
        entry.RequestedEnd = dto.RequestedEnd != DateTime.MinValue ? dto.RequestedEnd : entry.RequestedEnd;
        entry.Comment = dto.Comment;
        entry.ParticipantCount = dto.ParticipantCount;
        entry.status = dto.Status;
        entry.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        string startChanges = entry.RequestedStart.ToString();

        if (oldStart != DateTime.MinValue)
        {
            startChanges = $"""
                <p>Old start time: {TimeZoneInfo.ConvertTimeFromUtc(oldStart, TimeZoneInfo.Local)}</p>
                <p>New start time: {TimeZoneInfo.ConvertTimeFromUtc(entry.RequestedStart, TimeZoneInfo.Local)}</p>
                """;
        }

        string endChanges = entry.RequestedEnd.ToString();

        if (oldEnd != DateTime.MinValue)
        {
            endChanges = $"""
                <p>Old end time: {TimeZoneInfo.ConvertTimeFromUtc(oldEnd, TimeZoneInfo.Local)}</p>
                <p>New end time: {TimeZoneInfo.ConvertTimeFromUtc(entry.RequestedEnd, TimeZoneInfo.Local)}</p>
                """;
        }

        bool emailSent = true;
        try
        {
            await _emailService.SendEmailAsync(
                entry.User.Email,
                "Venteliste opdateret - MercBooking",
                $"""
                <h2>Din venteliste er blevet opdateret</h2>
                <p>Rum: {entry.Room.Name}</p>
                <p>Start:</p>
                {startChanges}
                <p>Slut:</p>
                {endChanges}
                """
            );
        } catch
        {
            emailSent = false;
        }

        return Ok(emailSent ? "Ventelisten er blevet opdateret." : "Ventelisten er blevet opdateret, men der opstod en fejl ved afsendelse af e-mail.");
    }

    [Authorize(Roles = "Teacher,Admin")]
    [HttpPut("Cancel/{id}")]
    public async Task<IActionResult> Cancel(int id)
    {
        if (id <= 0)
            return BadRequest("Ugyldigt venteliste-ID.");

        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();


        var entry = await _context.WaitlistEntries
            .Include(w => w.User)
            .Include(w => w.Room)
            .FirstOrDefaultAsync(w => w.Id == id);

        if (entry == null)
            return NotFound("Venteliste entry blev ikke fundet.");

        if (entry.UserId != userId && !User.IsInRole("Admin"))
            return StatusCode(403, "Du har ikke tilladelse til at annullere denne venteliste.");

        if (entry.status == WaitlistStatus.Cancelled)
            return Conflict("Ventelisten er allerede annulleret.");

        entry.status = WaitlistStatus.Cancelled;
        entry.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        bool emailSent = true;
        try
        {
            await _emailService.SendEmailAsync(
                entry.User.Email,
                "Venteliste annulleret - MercBooking",
                $"""
                <h2>Din venteliste er blevet annulleret</h2>
                <p>Rum: {entry.Room.Name}</p>
                <p>Start: {TimeZoneInfo.ConvertTimeFromUtc(entry.RequestedStart, TimeZoneInfo.Local)}</p>
                <p>Slut: {TimeZoneInfo.ConvertTimeFromUtc(entry.RequestedEnd, TimeZoneInfo.Local)}</p>
                <p>Status: Annulleret</p>
                """
            );
        }
        catch
        {
            emailSent = false;
        }

        return Ok(emailSent ? "Ventelisten er blevet annulleret." : "Ventelisten er blevet annulleret, men der opstod en fejl ved afsendelse af e-mail.");
    }

    // DELETE: api/WaitlistEntries/delete/5
    [Authorize(Roles = "Admin")]
    [HttpDelete("delete/{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (id <= 0)
            return BadRequest("Ugyldigt venteliste-ID.");

        var entry = await _context.WaitlistEntries
            .Include(w => w.User)
            .Include(w => w.Room)
            .FirstOrDefaultAsync(w => w.Id == id);

        if (entry == null)
            return NotFound("Venteliste entry blev ikke fundet.");

        _context.WaitlistEntries.Remove(entry);
        await _context.SaveChangesAsync();

        return NoContent();
    }
}
