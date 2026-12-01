namespace MercBooking.Api.Models;

public class Bookings
{
    public int Id { get; set; }

    public int UserId { get; set; }
    public Users User { get; set; } = null!;

    public int RoomId { get; set; }
    public Rooms Room { get; set; } = null!;

    public DateTime BookingStart { get; set; }
    public DateTime BookingEnd { get; set; }
    public string Comment { get; set; } = string.Empty;
    public BookingStatus Status { get; set; }
    public int ParticipantCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}
public enum BookingStatus { Booked, Cancelled }
