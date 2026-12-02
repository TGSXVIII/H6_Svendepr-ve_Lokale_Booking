namespace MercBooking.Api.Data;

public static class DbInitializer
{
    public static async Task SeedAsync(AppDbContext context)
    {
        if (await context.Users.AnyAsync())
            return;

        var categories = new List<Categories>
        {
            new Categories { Name = "Classroom" },
            new Categories { Name = "Computer Room" },
            new Categories { Name = "Meeting Room" }
        };

        context.Categories.AddRange(categories);

        await context.SaveChangesAsync();

        var equipment = new List<Equipment>
        {
            new Equipment { Name = "Computer" },
            new Equipment { Name = "Projector" },
            new Equipment { Name = "Whiteboard" },
            new Equipment { Name = "Keyboard" },
            new Equipment { Name = "Mouse" },
            new Equipment { Name = "Monitor" },
            new Equipment { Name = "Webcam" },
            new Equipment { Name = "Microphone" }
        };

        context.Equipment.AddRange(equipment);

        await context.SaveChangesAsync();

        var passwordHasher = new PasswordHasher<Users>();

        var users = new List<Users>
        {
            new Users
            {
                Username = "admin",
                Email = "admin@test.dk",
                role = Role.Admin
            },
            new Users
            {
                Username = "teacher1",
                Email = "teacher1@test.dk",
                role = Role.Teacher
            },
            new Users
            {
                Username = "student1",
                Email = "student1@test.dk",
                role = Role.Student
            }
        };

        foreach (var user in users)
        {
            user.Password = passwordHasher.HashPassword(user, "Test1234!");
        }

        context.Users.AddRange(users);

        await context.SaveChangesAsync();

        var rooms = new List<Rooms>
        {
            new Rooms
            {
                Name = "Classroom 101",
                floor = "1",
                number = "A.101",
                Capacity = 30,
                CategoryId = categories[0].Id
            },
            new Rooms
            {
                Name = "Classroom 102",
                floor = "1",
                number = "A.102",
                Capacity = 25,
                CategoryId = categories[0].Id
            },
            new Rooms
            {
                Name = "Computer Room 103",
                floor = "1",
                number = "A.103",
                Capacity = 20,
                CategoryId = categories[1].Id
            },
            new Rooms
            {
                Name = "Computer Room 104",
                floor = "1",
                number = "A.104",
                Capacity = 25,
                CategoryId = categories[1].Id
            },
            new Rooms
            {
                Name = "Meeting Room 106",
                floor = "1",
                number = "A.106",
                Capacity = 10,
                CategoryId = categories[2].Id
            }
        };

        context.Rooms.AddRange(rooms);

        await context.SaveChangesAsync();

        var roomEquipment = new List<RoomEquipment>
        {
            // Classroom 101
            new RoomEquipment 
            { 
                RoomId = rooms[0].Id, 
                EquipmentId = equipment[1].Id, 
                Quantity = 1 
            },
            new RoomEquipment 
            { 
                RoomId = rooms[0].Id, 
                EquipmentId = equipment[2].Id, 
                Quantity = 1 
            },

            // Classroom 102
            new RoomEquipment 
            { 
                RoomId = rooms[1].Id, 
                EquipmentId = equipment[2].Id, 
                Quantity = 1 
            },

            // Computer Room 103
            new RoomEquipment 
            { 
                RoomId = rooms[2].Id, 
                EquipmentId = equipment[0].Id, 
                Quantity = 20 
            },
            new RoomEquipment 
            { 
                RoomId = rooms[2].Id, 
                EquipmentId = equipment[3].Id, 
                Quantity = 20 
            },
            new RoomEquipment 
            { 
                RoomId = rooms[2].Id, 
                EquipmentId = equipment[4].Id, 
                Quantity = 20 
            },
            new RoomEquipment 
            { 
                RoomId = rooms[2].Id, 
                EquipmentId = equipment[5].Id, 
                Quantity = 20 
            },

            // Computer Room 202
            new RoomEquipment 
            { 
                RoomId = rooms[3].Id, 
                EquipmentId = equipment[0].Id, 
                Quantity = 25 
            },
            new RoomEquipment 
            { 
                RoomId = rooms[3].Id, 
                EquipmentId = equipment[6].Id, 
                Quantity = 2 
            },

            // Meeting Room 301
            new RoomEquipment 
            { 
                RoomId = rooms[4].Id, 
                EquipmentId = equipment[1].Id, 
                Quantity = 1 
            },
            new RoomEquipment 
            { 
                RoomId = rooms[4].Id, 
                EquipmentId = equipment[7].Id, 
                Quantity = 2 
            }
        };

        context.RoomEquipment.AddRange(roomEquipment);

        await context.SaveChangesAsync();

        var random = new Random();

        var bookings = new List<Bookings>();

        var startDate = DateTime.UtcNow.Date.AddDays(-14);

        for (int i = 0; i < 20; i++)
        {
            var room = rooms[random.Next(rooms.Count)];
            var user = users[random.Next(users.Count)];

            var bookingStart = startDate.AddDays(random.Next(0, 30))
                .AddHours(random.Next(8, 16));

            var bookingEnd = bookingStart.AddHours(random.Next(1, 4));

            // Check for overlapping bookings
            bool overlaps = bookings.Any(b =>
                b.RoomId == room.Id &&
                b.Status != BookingStatus.Cancelled &&
                b.BookingStart < bookingEnd &&
                b.BookingEnd > bookingStart);

            if (overlaps)
            {
                continue;
            }

            var booking = new Bookings
            {
                UserId = user.Id,
                RoomId = room.Id,
                BookingStart = bookingStart,
                BookingEnd = bookingEnd,
                Comment = "Generated test booking",
                Status = random.Next(0, 5) == 0
                    ? BookingStatus.Cancelled
                    : BookingStatus.Booked,
                ParticipantCount = random.Next(1, room.Capacity + 1),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            bookings.Add(booking);
        }

        context.Bookings.AddRange(bookings);

        await context.SaveChangesAsync();
    }
}
