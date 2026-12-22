using System.Globalization;
using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Schedules;
using Irb.Core.Domain.Schedules;
using Mediator;

namespace Irb.Core.Application.UseCases.Schedules.Commands.CreateSchedule;

public sealed record CreateScheduleCommand(
    Guid RobotId,
    string Name,
    int DaysMask,
    string TimeOfDay,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors,
    bool Enabled) : ICommand<ScheduleResponse>;

public sealed class CreateScheduleValidator : AbstractValidator<CreateScheduleCommand>
{
    public CreateScheduleValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(Schedule.NameMaxLength);
        RuleFor(x => x.DaysMask).InclusiveBetween(1, Schedule.AllDaysMask);
        RuleFor(x => x.TimeOfDay)
            .NotEmpty()
            .Must(v => TimeOnly.TryParseExact(v, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            .WithMessage("TimeOfDay must use HH:mm format.");
        RuleFor(x => x.AreaIds).NotEmpty();
    }
}

public sealed class CreateScheduleHandler(
    IScheduleRepository scheduleRepository,
    IRobotRepository robotRepository,
    ICurrentUser currentUser,
    TimeProvider timeProvider)
    : ICommandHandler<CreateScheduleCommand, ScheduleResponse>
{
    public async ValueTask<ScheduleResponse> Handle(CreateScheduleCommand command, CancellationToken cancellationToken)
    {
        _ = await robotRepository.GetByIdAsync(command.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.RobotId}' was not found.");

        var time = TimeOnly.ParseExact(command.TimeOfDay, "HH:mm", CultureInfo.InvariantCulture);
        var schedule = Schedule.Create(
            command.RobotId,
            command.Name,
            command.DaysMask,
            time,
            command.AreaIds,
            command.CleaningMotors,
            command.Enabled,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

        await scheduleRepository.AddAsync(schedule, cancellationToken);
        await scheduleRepository.SaveChangesAsync(cancellationToken);

        var created = await scheduleRepository.GetByIdAsync(schedule.Id, cancellationToken) ?? schedule;
        return created.ToResponse();
    }
}
