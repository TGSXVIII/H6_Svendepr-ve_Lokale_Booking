namespace MercBooking.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class EquipmentController : ControllerBase
{
    private readonly AppDbContext _context;

    public EquipmentController(AppDbContext context)
    {
        _context = context;
    }

    // GET: api/Equipment
    [Authorize]
    [HttpGet("getAll")]
    public async Task<IActionResult> GetAll()
    {
        var equipment = await _context.Equipment
            .Select(e => new EquipmentGetDTO
            {
                Id = e.Id,
                Name = e.Name
            })
            .ToListAsync();

        return Ok(equipment);
    }

    // GET: api/Equipment/5
    [Authorize]
    [HttpGet("getById/{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        if (id <= 0)
            return BadRequest("Invalid udstyrs ID.");

        var equipment = await _context.Equipment
            .Where(e => e.Id == id)
            .Select(e => new EquipmentGetDTO
            {
                Id = e.Id,
                Name = e.Name
            })
            .FirstOrDefaultAsync();

        if (equipment == null)
            return NotFound();

        return Ok(equipment);
    }

    [Authorize]
    [HttpGet("getByRoomId/{id}")]
    public async Task<IActionResult> GetByRoomId(int id)
    {
        if (id <= 0)
            return BadRequest("Invalid lokale ID.");

        if (!await _context.Rooms.AnyAsync(r => r.Id == id))
            return NotFound("Rum ikke fundet.");

        var roomEquipment = await _context.RoomEquipment
            .Where(re => re.RoomId == id)
            .Include(re => re.Equipment)
            .Select(re => new RoomEquipmentWithoutRoomGetDTO
            {
                Id = re.Id,
                Equipment = new EquipmentGetDTO
                {
                    Id = re.Equipment.Id,
                    Name = re.Equipment.Name,
                },
                Quantity = re.Quantity
            })
            .ToListAsync();

        return Ok(roomEquipment);
    }

    // POST: api/Equipment
    [Authorize(Roles = "Admin")]
    [HttpPost("create")]
    public async Task<IActionResult> Create(EquipmentCreateDTO dto)
    {
        if (await _context.Equipment.AnyAsync(e => e.Name == dto.Name))
            return Conflict("Udstyr med dette navn eksisterer allerede.");

        var newEquipment = new Equipment
        {
            Name = dto.Name
        };

        _context.Equipment.Add(newEquipment);
        await _context.SaveChangesAsync();

        var result = new EquipmentGetDTO
        {
            Id = newEquipment.Id,
            Name = newEquipment.Name
        };

        return CreatedAtAction(
            nameof(GetById),
            new { id = newEquipment.Id },
            result
        );
    }

    // PUT: api/Equipment/5
    [Authorize(Roles = "Admin")]
    [HttpPut("update/{id}")]
    public async Task<IActionResult> Update(int id, EquipmentUpdateDTO dto)
    {
        if (id <= 0)
            return BadRequest("Invalid udstyrs ID.");

        if (await _context.Equipment.AnyAsync(e => e.Name == dto.Name && e.Id != id))
            return Conflict("Udstyr med dette navn eksisterer allerede.");
        var equipment = await _context.Equipment.FindAsync(id);

        if (equipment == null)
            return NotFound();

        equipment.Name = dto.Name;

        await _context.SaveChangesAsync();

        return NoContent();
    }

    // DELETE: api/Equipment/5
    [Authorize(Roles = "Admin")]
    [HttpDelete("delete/{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (id <= 0)
            return BadRequest("Invalid equipment ID.");

        if (await _context.RoomEquipment.AnyAsync(re => re.EquipmentId == id))
            return Conflict("Cannot delete equipment that is assigned to rooms.");

        var equipment = await _context.Equipment.FindAsync(id);

        if (equipment == null)
            return NotFound();

        _context.Equipment.Remove(equipment);
        await _context.SaveChangesAsync();

        return NoContent();
    }
}
