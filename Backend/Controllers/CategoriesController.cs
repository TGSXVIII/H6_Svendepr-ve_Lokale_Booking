namespace MercBooking.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CategoriesController : ControllerBase
{
    private readonly AppDbContext _context;

    public CategoriesController(AppDbContext context)
    {
        _context = context;
    }

    // GET: api/Categories/getAll
    [Authorize]
    [HttpGet("getAll")]
    public async Task<IActionResult> GetAll()
    {
        var categories = await _context.Categories
            .Select(c => new CategoryGetDTO
            {
                Id = c.Id,
                Name = c.Name
            })
            .ToListAsync();

        return Ok(categories);
    }

    // GET: api/Categories/getById/5
    [Authorize]
    [HttpGet("getById/{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        if (id <= 0)
            return BadRequest("Invalid kategori ID.");
        
        var category = await _context.Categories
            .Where(c => c.Id == id)
            .Select(c => new CategoryGetDTO
            {
                Id = c.Id,
                Name = c.Name
            })
            .FirstOrDefaultAsync();

        if (category == null)
            return NotFound();

        return Ok(category);
    }

    // POST: api/Categories/create
    [Authorize(Roles = "Teacher, Admin")]
    [HttpPost("create")]
    public async Task<IActionResult> Create(CategoryCreateDTO dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest("Kategori navn må ikke være tomt.");

        if (await _context.Categories.AnyAsync(c => c.Name == dto.Name))
            return Conflict("Kategori med dette navn eksisterer allerede.");

        var newCategory = new Categories
        {
            Name = dto.Name
        };

        _context.Categories.Add(newCategory);
        await _context.SaveChangesAsync();

        var result = new CategoryGetDTO
        {
            Id = newCategory.Id,
            Name = newCategory.Name
        };

        return CreatedAtAction(
            nameof(GetById),
            new { id = newCategory.Id },
            result
        );
    }

    // PUT: api/Categories/update/5
    [Authorize(Roles = "Teacher, Admin")]
    [HttpPut("update/{id}")]
    public async Task<IActionResult> Update(int id, CategoryUpdateDTO dto)
    {
        if (id <= 0)
            return BadRequest("Invalid kategori ID.");

        if (string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest("Kategori navn må ikke være tomt.");

        if (await _context.Categories.AnyAsync(c => c.Name == dto.Name && c.Id != id))
            return Conflict("Kategori med dette navn eksisterer allerede.");

        var category = await _context.Categories.FindAsync(id);

        if (category == null)
            return NotFound();

        category.Name = dto.Name;

        await _context.SaveChangesAsync();

        return NoContent();
    }

    // DELETE: api/Categories/delete/5
    [Authorize(Roles = "Teacher, Admin")]
    [HttpDelete("delete/{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (id <= 0)
            return BadRequest("Invalid kategori ID.");

        if (await _context.Rooms.AnyAsync(r => r.CategoryId == id))
            return Conflict("Kan ikke slette kategori, da der er tilknyttede lokaler.");

        var category = await _context.Categories.FindAsync(id);

        if (category == null)
            return NotFound();

        _context.Categories.Remove(category);
        await _context.SaveChangesAsync();

        return NoContent();
    }
}
