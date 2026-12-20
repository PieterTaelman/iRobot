using System.Globalization;
using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Common.Validation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Schedules;
using Irb.Core.Domain.Schedules;
using Mediator;

namespace Irb.Core.Application.UseCases.Schedules.Commands.UpdateSchedule;

public sealed record UpdateScheduleCommand(
    Guid Id,
    string Name,
    int DaysMask,
    string TimeOfDay,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors,
    bool Enabled,
    string RowVersion) : ICommand<ScheduleResponse>;

public sealed class UpdateScheduleValidator : AbstractValidator<UpdateScheduleCommand>
{
    public UpdateScheduleValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(Schedule.NameMaxLength);
        RuleFor(x => x.DaysMask).InclusiveBetween(1, Schedule.AllDaysMask);
        RuleFor(x => x.TimeOfDay)
            .NotEmpty()
            .Must(v => TimeOnly.TryParseExact(v, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            .WithMessage("TimeOfDay must use HH:mm format.");
        RuleFor(x => x.AreaIds).NotEmpty();
        RuleFor(x => x.RowVersion)
            .NotEmpty()
            .Must(RowVersionRules.IsValidBase64)
            .WithMessage("RowVersion must be a valid base64 string.");
    }
}

public sealed class UpdateScheduleHandler(
    IScheduleRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider)
    : ICommandHandler<UpdateScheduleCommand, ScheduleResponse>
{
    public async ValueTask<ScheduleResponse> Handle(UpdateScheduleCommand command, CancellationToken cancellationToken)
    {
        var schedule = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Schedule '{command.Id}' was not found.");

        var expected = Convert.FromBase64String(command.RowVersion);
        if (!schedule.RowVersion.SequenceEqual(expected))
        {
            throw new ConcurrencyException("Schedule was modified by someone else. Reload and try again.");
        }

        var time = TimeOnly.ParseExact(command.TimeOfDay, "HH:mm", CultureInfo.InvariantCulture);
        schedule.Update(
            command.Name,
            command.DaysMask,
            time,
            command.AreaIds,
            command.CleaningMotors,
            command.Enabled,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

        await repository.UpdateAsync(schedule, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        var updated = await repository.GetByIdAsync(schedule.Id, cancellationToken) ?? schedule;
        return updated.ToResponse();
    }
}
