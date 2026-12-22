using FluentValidation;
using Irb.Core.Application.Repositories;
using Mediator;

namespace Irb.Core.Application.UseCases.Schedules.Commands.DeleteSchedule;

public sealed record DeleteScheduleCommand(Guid Id) : ICommand<Unit>;

public sealed class DeleteScheduleValidator : AbstractValidator<DeleteScheduleCommand>
{
    public DeleteScheduleValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class DeleteScheduleHandler(IScheduleRepository repository)
    : ICommandHandler<DeleteScheduleCommand, Unit>
{
    public async ValueTask<Unit> Handle(DeleteScheduleCommand command, CancellationToken cancellationToken)
    {
        _ = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Schedule '{command.Id}' was not found.");

        await repository.DeleteAsync(command.Id, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);
        return Unit.Value;
    }
}
