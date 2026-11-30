namespace MercBooking.Api.Controllers;
 
[ApiController]
[Route("api/[controller]")]
public class BookingsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IEmailService _emailService;
 
    public BookingsController(AppDbContext context, IEmailService emailService)
    {
        _context = context;
        _emailService = emailService;
    }
 
    // GET: api/Bookings
    [Authorize]
    [HttpGet("getAll")]
    public async Task<IActionResult> GetAll()
    {
        var bookings = await _context.Bookings
            .Select(b => new BookingGetDTO
            {
                Id = b.Id,
                User = new UserGetDTO
                {
                    Id = b.User.Id,
                    Username = b.User.Username,
                    Email = b.User.Email,
                    Role = b.User.role.ToString()
                },
                Room = new RoomGetDTO
                {
                    Id = b.Room.Id,
                    Name = b.Room.Name,
                    Capacity = b.Room.Capacity,
                    floor = b.Room.floor,
                    number = b.Room.number,
                    isActive = b.Room.isActive,
                    Category = new CategoryGetDTO
                    {
                        Id = b.Room.Category.Id,
                        Name = b.Room.Category.Name
                    },
                    RoomEquipment = b.Room.RoomEquipment
                    .Select(re => new RoomEquipmentWithoutRoomGetDTO
                    {
                        Id = re.Id,
                        Equipment = new EquipmentGetDTO
                        {
                            Id = re.Equipment.Id,
                            Name = re.Equipment.Name
                        },
                        Quantity = re.Quantity
                    })
                    .ToList()
                },
                BookingStart = b.BookingStart,
                BookingEnd = b.BookingEnd,
                Comment = b.Comment,
                Status = b.Status,
                ParticipantCount = b.ParticipantCount,
                CreatedAt = b.CreatedAt,
                UpdatedAt = b.UpdatedAt
            })
            .ToListAsync();
 
        return Ok(bookings);
    }
 
    // GET: api/Bookings/5
    [Authorize]
    [HttpGet("getById/{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        var booking = await _context.Bookings
            .Where(b => b.Id == id)
            .Include(r => r.User)
            .Include(r => r.Room)
            .Include(r => r.Room.Category)
            .Select(b => new BookingGetDTO
            {
                Id = b.Id,
                User = new UserGetDTO
                {
                    Id = b.User.Id,
                    Username = b.User.Username,
                    Email = b.User.Email,
                    Role = b.User.role.ToString()
                },
                Room = new RoomGetDTO
                {
                    Id = b.Room.Id,
                    Name = b.Room.Name,
                    Capacity = b.Room.Capacity,
                    floor = b.Room.floor,
                    number = b.Room.number,
                    isActive = b.Room.isActive,
                    Category = new CategoryGetDTO
                    {
                        Id = b.Room.Category.Id,
                        Name = b.Room.Category.Name
                    }
                },
                BookingStart = b.BookingStart,
                BookingEnd = b.BookingEnd,
                Comment = b.Comment,
                Status = b.Status,
                ParticipantCount = b.ParticipantCount,
                CreatedAt = b.CreatedAt,
                UpdatedAt = b.UpdatedAt
            })
            .FirstOrDefaultAsync();
 
        if (booking == null)
            return NotFound();
 
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
 
        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();
 
        if (booking.User.Id != userId &&
            !User.IsInRole("Teacher") &&
            !User.IsInRole("Admin"))
        {
            return Forbid();
        }
 
        return Ok(booking);
    }
 
    // POST: api/Bookings
    [Authorize (Roles = "Teacher,Admin")]
    [HttpPost("create")]
    public async Task<IActionResult> Create(BookingCreateDTO dto)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
 
        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();
 
        var user = await _context.Users.FindAsync(userId);
 
        if (user == null)
        {
            return BadRequest("User does not exist.");
        }
 
        var room = await _context.Rooms.FindAsync(dto.RoomId);
        if (room == null || !room.isActive)
        {
            return BadRequest("Rummet eksistere ikke eller er ikke tilgængeligt for booking.");
        }

        if(dto.ParticipantCount <= 0)
            return BadRequest("Der skal mindst være 1 deltager.");

        if (dto.BookingStart >= dto.BookingEnd)
        {
            return BadRequest("Booking start tid skal være før slut tid.");
        }

        if (dto.BookingStart < DateTime.UtcNow)
        {
            return BadRequest("Booking start tid skal være i fremtiden.");
        }

        if (await _context.Bookings.AnyAsync(b =>
            b.Status != BookingStatus.Cancelled &&
            b.RoomId == dto.RoomId &&
            b.BookingStart < dto.BookingEnd &&
            b.BookingEnd > dto.BookingStart))
        {
            return BadRequest("Rummet er allerede booket i den periode.");
        }
 
        var newBooking = new Bookings
        {
            User = user,
            RoomId = dto.RoomId,
            Room = room,
            BookingStart = dto.BookingStart,
            BookingEnd = dto.BookingEnd,
            Comment = dto.Comment,
            Status = BookingStatus.Booked,
            ParticipantCount = dto.ParticipantCount,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
 
        _context.Bookings.Add(newBooking);
        await _context.SaveChangesAsync();

        bool emailSent = true;

        try
        {
            
            await _emailService.SendEmailAsync(
                user.Email,
                "Booking oprettet - MercBooking",
                $"""
                <h2>Din booking er blevet oprettet!</h2>
                <p>Rum: {newBooking.Room.Name}</p>
                <p>Start: {TimeZoneInfo.ConvertTimeFromUtc(newBooking.BookingStart, TimeZoneInfo.Local)}</p>
                <p>Slut: {TimeZoneInfo.ConvertTimeFromUtc(newBooking.BookingEnd, TimeZoneInfo.Local)}</p>
                """
            );
        }
        catch
        {
            emailSent = false;
        }
 
        return CreatedAtAction(
            nameof(GetById),
            new { id = newBooking.Id },
            new
            {
                Booking = newBooking,
                EmailSent = emailSent,
                Message = emailSent
                    ? "Booking oprettet og en mail er sendt til dig."
                    : "Booking oprettet, men mailen fejlede i at blive sendt."
            });
    }
 
    // PUT: api/Bookings/5
    [Authorize(Roles = "Teacher,Admin")]
    [HttpPut("update/{id}")]
    public async Task<IActionResult> Update(int id, BookingUpdateDTO dto)
    {
        var booking = await _context.Bookings
            .Include(b => b.User)
            .Include(b => b.Room)
            .FirstOrDefaultAsync(b => b.Id == id);
 
        if (booking == null)
            return NotFound();

        if(dto.BookingEnd == DateTime.MinValue)
            dto.BookingEnd = booking.BookingEnd;

        if(dto.BookingStart == DateTime.MinValue)
            dto.BookingStart = booking.BookingStart;

        if (dto.BookingStart >= dto.BookingEnd)
            return BadRequest("Booking start skal være før booking slut.");

        if (dto.BookingStart < DateTime.UtcNow)
            return BadRequest("Booking start skal være i fremtiden.");
        
        DateTime oldStart = DateTime.MinValue;
        if(booking.BookingStart != dto.BookingStart)
            oldStart = booking.BookingStart;

        DateTime oldEnd = DateTime.MinValue;
        if(booking.BookingEnd != dto.BookingEnd)
            oldEnd = booking.BookingEnd;

        dto.RoomId = dto.RoomId != 0 ? dto.RoomId : booking.RoomId;

        var newRoom = await _context.Rooms.FindAsync(dto.RoomId);

        if (newRoom == null || !newRoom.isActive)
            return BadRequest("Rummet eksisterer ikke eller er ikke tilgængeligt.");

        if(await _context.Bookings.AnyAsync(b => 
        b.Id != booking.Id &&
        b.Status != BookingStatus.Cancelled &&
        b.RoomId == dto.RoomId &&
        b.BookingStart < dto.BookingEnd &&
        b.BookingEnd > dto.BookingStart
        ))
            return BadRequest("Rummet er allerede booked i den periode");

        booking.RoomId = dto.RoomId;
        booking.Room = newRoom;
        booking.BookingStart = dto.BookingStart != DateTime.MinValue ? dto.BookingStart : booking.BookingStart;
        booking.BookingEnd = dto.BookingEnd != DateTime.MinValue ? dto.BookingEnd : booking.BookingEnd;
        booking.Comment = dto.Comment != string.Empty ? dto.Comment : booking.Comment;
        booking.ParticipantCount = dto.ParticipantCount != 0 ? dto.ParticipantCount : booking.ParticipantCount;
        booking.UpdatedAt = DateTime.UtcNow;
        if (dto.Status.HasValue)
            booking.Status = dto.Status.Value;
        

        await _context.SaveChangesAsync();

        string startChanges = booking.BookingStart.ToString();

        if (oldStart != DateTime.MinValue)
        {
            startChanges += $"""
                <p>Old start time: {TimeZoneInfo.ConvertTimeFromUtc(oldStart, TimeZoneInfo.Local)}</p>
                <p>New start time: {TimeZoneInfo.ConvertTimeFromUtc(booking.BookingStart, TimeZoneInfo.Local)}</p>
                """;
        }

        string endChanges = booking.BookingEnd.ToString();
        if (oldEnd != DateTime.MinValue)
        {
            endChanges = $"""
                <p>Old end time: {TimeZoneInfo.ConvertTimeFromUtc(oldEnd, TimeZoneInfo.Local)}</p>
                <p>New end time: {TimeZoneInfo.ConvertTimeFromUtc(booking.BookingEnd, TimeZoneInfo.Local)}</p>
                """;
        }

        bool mailsent = true;
        try
        {
            await _emailService.SendEmailAsync(
                booking.User.Email,
                "Booking Opdateret - MercBooking",
                $"""
                <h2>Din booking er blevet opdateret</h2>
                <p>Rum: {booking.Room.Name}</p>
                <p>Start: </p>
                <P>{startChanges} </P>
                <p>Slut: </p>
                <p>{endChanges} </P>
                """
            );
        }
        catch
        {
            mailsent = false;
        }
    
        return Ok(mailsent ? "Booking opdateret." : "Booking opdateret, men mail fejlede.");
        
    }

    [Authorize]
    [HttpPut("Cancel/{id}")]
    public async Task<IActionResult> Cancel(int id)
    {
        var booking = await _context.Bookings.Include(b => b.User)
            .Include(b => b.Room)
            .FirstOrDefaultAsync(b => b.Id == id);

        if (booking == null)
            return NotFound();

        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();

        if (booking.UserId != userId && !User.IsInRole("Admin"))
            return Forbid();
        
        if (booking.BookingEnd < DateTime.UtcNow)
            return BadRequest("Denne booking er allerede over");

        if (booking.Status == BookingStatus.Cancelled)
            return BadRequest("Booking er allerede annuleret.");

        booking.Status = BookingStatus.Cancelled;
        booking.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        bool mailsent = true;
        try
        {
            await _emailService.SendEmailAsync(
                booking.User.Email,
                "Booking anulleret - MercBooking",
                $"""
                <h2>Din booking er blevet aflyst</h2>
                <p>Rum: {booking.Room.Name}</p>
                <p>Start: {TimeZoneInfo.ConvertTimeFromUtc(booking.BookingStart, TimeZoneInfo.Local)}</p>
                <p>Slut: {TimeZoneInfo.ConvertTimeFromUtc(booking.BookingEnd, TimeZoneInfo.Local)}</p>
                """
            );
        }
        catch
        {
            mailsent = false;
        }

        var waitlistEntry = await _context.WaitlistEntries
            .Include(e => e.User)
            .Where(e => 
                e.RoomId == booking.RoomId &&
                e.RequestedStart < booking.BookingEnd &&
                e.RequestedEnd > booking.BookingStart &&
                e.status == WaitlistStatus.Pending)
            .OrderBy(e => e.CreatedAt)
            .FirstOrDefaultAsync();

        if (waitlistEntry != null)
        {
            var newOffer = new WaitlistOffers
            {
                WaitlistEntryId = waitlistEntry.Id,
                BookingId = booking.Id,
                Status = OfferStatus.Pending,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            _context.WaitlistOffers.Add(newOffer);
            await _context.SaveChangesAsync();

            try
            {
                
            await _emailService.SendEmailAsync(
                waitlistEntry.User.Email,
                "Nyt venteliste offer - MercBooking",
                $"""
                <h2>Du har fået tilbudt en booking!</h2>
                <p>Et lokale er blevet ledigt, og du har fået tilbuddet.</p>
                <p>Rum: {booking.Room.Name}</p>
                <p>Start: {TimeZoneInfo.ConvertTimeFromUtc(booking.BookingStart, TimeZoneInfo.Local)}</p>
                <p>Slut: {TimeZoneInfo.ConvertTimeFromUtc(booking.BookingEnd, TimeZoneInfo.Local)}</p>
                <p>Log ind på MercBooking for at acceptere eller afvise tilbuddet.</p>
                """
            );
            }
            catch
            {
                mailsent = false;
            }
        }

        return Ok (mailsent ? "Booking annuleret" : "Booking annuleret, men mail fejlede i at sende");
    }

    // DELETE: api/Bookings/5
    [Authorize]
    [HttpDelete("delete/{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var booking = await _context.Bookings.FindAsync(id);
 
        if (booking == null)
            return NotFound();
 
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
 
        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();
 
        if (booking.UserId != userId && !User.IsInRole("Admin"))
            return Forbid();
 
        _context.Bookings.Remove(booking);
        await _context.SaveChangesAsync();
 
        return NoContent();
    }
 
    // GET: api/bookings/CurrentUserBookings
    [Authorize]
    [HttpGet("CurrentUserBookings")]
    public async Task<IActionResult> CurrentUserBookings()
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
    
        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();
    
        var bookings = await _context.Bookings
            .AsNoTracking()
            .Where(b => b.UserId == userId)
            .Include(b => b.User)
            .Include(b => b.Room)
                .ThenInclude(r => r.Category)
            .OrderByDescending(b => b.BookingStart)
            .Select(b => new BookingGetDTO
            {
                Id = b.Id,
                User = new UserGetDTO
                {
                    Id = b.User.Id,
                    Username = b.User.Username,
                    Email = b.User.Email,
                    Role = b.User.role.ToString()
                },
                Room = new RoomGetDTO
                {
                    Id = b.Room.Id,
                    Name = b.Room.Name,
                    Capacity = b.Room.Capacity,
                    floor = b.Room.floor,
                    number = b.Room.number,
                    isActive = b.Room.isActive,
                    Category = new CategoryGetDTO
                    {
                        Id = b.Room.Category.Id,
                        Name = b.Room.Category.Name
                    }
                },
                BookingStart = b.BookingStart,
                BookingEnd = b.BookingEnd,
                Comment = b.Comment,
                Status = b.Status,
                ParticipantCount = b.ParticipantCount,
                CreatedAt = b.CreatedAt,
                UpdatedAt = b.UpdatedAt
            })
            .ToListAsync();
    
        return Ok(bookings);
    }
}
 